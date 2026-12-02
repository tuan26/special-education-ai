import type { ServiceDeps } from "../../../shared/deps.ts";
import type { TenantContext } from "../../authz/index.ts";
import { assertCan, inTenant } from "./tx.ts";

/** Module catalog (data-model §2.13): `core` is always on; optional modules are declared by later features. */
export const MODULE_CATALOG = ["core"] as const;

export async function getOrg(deps: Pick<ServiceDeps, "db">, ctx: TenantContext) {
  assertCan(ctx, "org.read");
  return inTenant(deps, ctx, async (trx) => {
    const o = await trx
      .selectFrom("organizations")
      .select([
        "id",
        "display_name",
        "contact_email",
        "contact_phone",
        "address",
        "timezone",
        "logo_file_id",
        "status",
        "version",
        "is_synthetic",
      ])
      .where("id", "=", ctx.organizationId)
      .executeTakeFirstOrThrow();
    return {
      id: o.id,
      displayName: o.display_name,
      contactEmail: o.contact_email,
      contactPhone: o.contact_phone,
      address: o.address,
      timezone: o.timezone,
      logoFileId: o.logo_file_id,
      status: o.status,
      version: o.version,
      isSynthetic: o.is_synthetic,
    };
  });
}

export async function getModules(deps: Pick<ServiceDeps, "db">, ctx: TenantContext) {
  assertCan(ctx, "module.read");
  return inTenant(deps, ctx, async (trx) => {
    const rows = await trx.selectFrom("module_settings").select(["module_key", "enabled"]).execute();
    const set = new Map(rows.map((r) => [r.module_key, r.enabled]));
    return MODULE_CATALOG.map((k) => ({
      moduleKey: k,
      enabled: k === "core" ? true : (set.get(k) ?? false),
    }));
  });
}
