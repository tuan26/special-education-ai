import type { ServiceDeps } from "../../../shared/deps.ts";
import type { TenantContext } from "../../authz/index.ts";
import { assertCan, inTenant } from "./tx.ts";

import { moduleCatalog } from "./org-settings.ts";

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
    // D-24a: recommend (never force) a second owner.
    const owners = await trx
      .selectFrom("role_assignments as ra")
      .innerJoin("memberships as m", "m.id", "ra.membership_id")
      .select("ra.id")
      .where("ra.role", "=", "owner")
      .where("ra.revoked_at", "is", null)
      .where("m.status", "=", "active")
      .execute();
    return {
      activeOwnerCount: owners.length,
      singleOwnerWarning: owners.length < 2,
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
    return moduleCatalog().map((k) => ({
      moduleKey: k,
      enabled: k === "core" ? true : (set.get(k) ?? false),
    }));
  });
}
