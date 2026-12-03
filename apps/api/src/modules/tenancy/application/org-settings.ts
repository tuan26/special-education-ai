import { createHash } from "node:crypto";
import { AppError, ForbiddenError, NotFoundError, ValidationError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import { sanitizeImage } from "../../platform/index.ts";
import { assertCan, inTenant } from "./tx.ts";

/** Organization settings (T097, FR-002) and module switches (FR-003). */
type Deps = Pick<ServiceDeps, "db" | "platformDb" | "clock" | "files">;
type Meta = { ip: string; requestId: string };

/** Module catalog: `core` is always on; later features register their keys (data-model §2.13). */
const CATALOG = new Set<string>(["core"]);
export function registerModule(key: string) {
  if (!/^[a-z][a-z0-9_]{1,40}$/.test(key)) throw new Error("invalid module key");
  CATALOG.add(key);
}
export const moduleCatalog = () => [...CATALOG];

const validTimezone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("vi-VN", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export async function updateOrg(
  deps: Deps,
  ctx: TenantContext,
  input: {
    displayName?: string | undefined;
    address?: string | null | undefined;
    contactPhone?: string | null | undefined;
    timezone?: string | undefined;
    version: number;
  },
  meta: Meta,
) {
  assertCan(ctx, "org.update");
  if (input.timezone && !validTimezone(input.timezone))
    throw ValidationError([{ path: "timezone", message: "Múi giờ không hợp lệ" }]);
  return inTenant(deps, ctx, async (trx) => {
    const o = await trx
      .selectFrom("organizations")
      .select(["display_name", "address", "contact_phone", "timezone", "version"])
      .where("id", "=", ctx.organizationId)
      .forUpdate()
      .executeTakeFirstOrThrow();
    if (o.version !== input.version) throw new AppError(409, "conflict", "Thông tin vừa được người khác sửa");
    const next = {
      display_name: input.displayName?.trim() ?? o.display_name,
      address: input.address === undefined ? o.address : input.address?.trim() || null,
      contact_phone: input.contactPhone === undefined ? o.contact_phone : input.contactPhone?.trim() || null,
      timezone: input.timezone ?? o.timezone,
    };
    await trx
      .updateTable("organizations")
      .set({ ...next, version: o.version + 1 })
      .where("id", "=", ctx.organizationId)
      .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "org.updated",
      outcome: "success",
      targetType: "organization",
      targetId: ctx.organizationId,
      before: {
        displayName: o.display_name,
        address: o.address,
        contactPhone: o.contact_phone,
        timezone: o.timezone,
      },
      after: {
        displayName: next.display_name,
        address: next.address,
        contactPhone: next.contact_phone,
        timezone: next.timezone,
      },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    return {
      displayName: next.display_name,
      address: next.address,
      contactPhone: next.contact_phone,
      timezone: next.timezone,
      version: o.version + 1,
    };
  });
}

export async function uploadLogo(deps: Deps, ctx: TenantContext, raw: Buffer, meta: Meta) {
  assertCan(ctx, "org.update");
  const { data, contentType } = await sanitizeImage("org_logo", raw);
  const fileId = newId();
  const key = `org/${ctx.organizationId}/org_logo/${fileId}`;
  await deps.files.storage.put(key, data);
  await inTenant(deps, ctx, async (trx) => {
    await trx
      .insertInto("file_objects")
      .values({
        id: fileId,
        organization_id: ctx.organizationId,
        storage_key: key,
        purpose: "org_logo",
        content_type: contentType,
        size_bytes: data.length,
        sha256: createHash("sha256").update(data).digest(),
        created_by: ctx.userId,
        deleted_at: null,
      })
      .execute();
    const old = await trx
      .selectFrom("organizations")
      .select("logo_file_id")
      .where("id", "=", ctx.organizationId)
      .executeTakeFirstOrThrow();
    await trx
      .updateTable("organizations")
      .set({ logo_file_id: fileId })
      .where("id", "=", ctx.organizationId)
      .execute();
    if (old.logo_file_id)
      await trx
        .updateTable("file_objects")
        .set({ deleted_at: deps.clock.now() })
        .where("id", "=", old.logo_file_id)
        .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "org.logo_updated",
      outcome: "success",
      targetType: "file",
      targetId: fileId,
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
  });
  return { logoFileId: fileId };
}

/** Logo bytes for members of the organization (re-checked on every request; no public link). */
export async function readLogo(deps: Deps, ctx: TenantContext) {
  assertCan(ctx, "org.read");
  const f = await inTenant(deps, ctx, (trx) =>
    trx
      .selectFrom("organizations as o")
      .innerJoin("file_objects as f", "f.id", "o.logo_file_id")
      .select(["f.storage_key", "f.content_type"])
      .where("o.id", "=", ctx.organizationId)
      .where("f.deleted_at", "is", null)
      .executeTakeFirst(),
  );
  if (!f) throw NotFoundError();
  const data = await deps.files.storage.get(f.storage_key);
  if (!data) throw NotFoundError();
  return { data, contentType: f.content_type };
}

/** Module enforcement for every route of a module (FR-003): disabled → 403 module_disabled. */
export async function assertModuleEnabled(deps: Pick<ServiceDeps, "db">, ctx: TenantContext, key: string) {
  if (key === "core") return;
  const row = await inTenant(deps, ctx, (trx) =>
    trx.selectFrom("module_settings").select("enabled").where("module_key", "=", key).executeTakeFirst(),
  );
  if (!row?.enabled) throw ForbiddenError("module_disabled");
}

export async function setModule(
  deps: Deps,
  actor: { userId: string; ip: string; requestId: string },
  orgId: string,
  key: string,
  enabled: boolean,
) {
  if (!CATALOG.has(key) || key === "core") throw NotFoundError();
  await deps.platformDb.transaction().execute(async (trx) => {
    const org = await trx.selectFrom("organizations").select("id").where("id", "=", orgId).executeTakeFirst();
    if (!org) throw NotFoundError();
    await trx
      .insertInto("module_settings")
      .values({ organization_id: orgId, module_key: key, enabled, updated_by: actor.userId })
      .onConflict((oc) =>
        oc
          .columns(["organization_id", "module_key"])
          .doUpdateSet({ enabled, updated_by: actor.userId, updated_at: deps.clock.now() }),
      )
      .execute();
    await recordAudit(trx, {
      organizationId: orgId,
      actorType: "platform_admin",
      actorUserId: actor.userId,
      action: enabled ? "module.enabled" : "module.disabled",
      outcome: "success",
      targetType: "module",
      after: { moduleKey: key, enabled },
      ipAddress: actor.ip,
      requestId: actor.requestId,
    });
  });
  return { moduleKey: key, enabled };
}
