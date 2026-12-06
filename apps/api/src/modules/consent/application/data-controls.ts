import { sql } from "kysely";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { NotFoundError } from "../../../shared/errors.ts";
import { recordAudit } from "../../audit/index.ts";

/**
 * Platform data controls (T079, FR-027b, FR-069; data-model org_data_controls, research R2-17).
 * Platform class: tenants read their own row (gate.getDataControls); only the platform role writes, and only through
 * `platform_set_data_controls` (reason mandatory). The route requires the platform context (platform administrator,
 * MFA at sign-in) + recent re-authentication + a typed confirmation; every change is audited
 * (`platform.data_controls.changed`, actor platform_admin, in the organization's audit log). Missing row = all locked.
 */
type Deps = Pick<ServiceDeps, "platformDb" | "clock">;
type Actor = { userId: string; ip: string; requestId: string };

export interface DataControlsView {
  organizationId: string;
  realDataEnabled: boolean;
  guardianV2Enabled: boolean;
  bulkVerificationEnabled: boolean;
  reason: string | null;
  updatedAt: string | null;
}

export async function getOrgDataControls(deps: Deps, orgId: string): Promise<DataControlsView> {
  const org = await deps.platformDb
    .selectFrom("organizations")
    .select("id")
    .where("id", "=", orgId)
    .executeTakeFirst();
  if (!org) throw NotFoundError();
  const r = await deps.platformDb
    .selectFrom("org_data_controls")
    .selectAll()
    .where("organization_id", "=", orgId)
    .executeTakeFirst();
  return {
    organizationId: orgId,
    realDataEnabled: r?.real_data_enabled === true,
    guardianV2Enabled: r?.guardian_v2_enabled === true,
    bulkVerificationEnabled: r?.bulk_verification_enabled === true,
    reason: r?.reason ?? null,
    updatedAt: r?.updated_at ? new Date(r.updated_at).toISOString() : null,
  };
}

export async function setOrgDataControls(
  deps: Deps,
  actor: Actor,
  orgId: string,
  input: {
    realDataEnabled?: boolean | undefined;
    guardianV2Enabled?: boolean | undefined;
    bulkVerificationEnabled?: boolean | undefined;
    reason: string;
  },
): Promise<DataControlsView> {
  const before = await getOrgDataControls(deps, orgId);
  const next = {
    realDataEnabled: input.realDataEnabled ?? before.realDataEnabled,
    guardianV2Enabled: input.guardianV2Enabled ?? before.guardianV2Enabled,
    bulkVerificationEnabled: input.bulkVerificationEnabled ?? before.bulkVerificationEnabled,
  };
  await deps.platformDb.transaction().execute(async (trx) => {
    await sql`select platform_set_data_controls(${orgId}::uuid, ${next.realDataEnabled}, ${next.guardianV2Enabled},
      ${next.bulkVerificationEnabled}, ${input.reason.trim()}, ${actor.userId}::uuid)`.execute(trx);
    await recordAudit(trx, {
      organizationId: orgId,
      actorType: "platform_admin",
      actorUserId: actor.userId,
      action: "platform.data_controls.changed",
      targetType: "org_data_controls",
      targetId: orgId,
      outcome: "success",
      reason: input.reason.trim().slice(0, 200),
      before: {
        realDataEnabled: before.realDataEnabled,
        guardianV2Enabled: before.guardianV2Enabled,
        bulkVerificationEnabled: before.bulkVerificationEnabled,
      },
      after: next,
      ipAddress: actor.ip,
      requestId: actor.requestId,
    });
  });
  return getOrgDataControls(deps, orgId);
}
