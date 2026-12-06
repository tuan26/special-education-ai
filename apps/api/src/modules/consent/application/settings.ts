import type { TenantContext } from "../../authz/index.ts";
import { recordAudit } from "../../audit/index.ts";
import { assertRole, type Deps, inConsentTx, type Meta } from "./tx.ts";

/**
 * Data request settings of the organization (T079, FR-018a; data-model consent_org_settings): due days (default 30,
 * 1–90) and warning window (default 7, 1–30). Values are placeholders until NB-03 confirms them (before G3).
 * Owner only (`student_settings.manage`, permissions §2 "hạn yêu cầu dữ liệu").
 */
export async function getDataRequestSettings(deps: Deps, ctx: TenantContext) {
  await assertRole(deps.db, ctx, "student_settings.manage");
  return inConsentTx(deps.db, ctx, async (trx) => {
    const s = await trx
      .selectFrom("consent_org_settings")
      .select(["dsr_due_days", "dsr_warning_days"])
      .where("organization_id", "=", ctx.organizationId)
      .executeTakeFirst();
    return { dsrDueDays: s?.dsr_due_days ?? 30, dsrWarningDays: s?.dsr_warning_days ?? 7 };
  });
}

export async function updateDataRequestSettings(
  deps: Deps,
  ctx: TenantContext,
  input: { dsrDueDays: number; dsrWarningDays: number },
  meta: Meta,
) {
  await assertRole(deps.db, ctx, "student_settings.manage");
  return inConsentTx(deps.db, ctx, async (trx) => {
    const before = await trx
      .selectFrom("consent_org_settings")
      .select(["dsr_due_days", "dsr_warning_days"])
      .where("organization_id", "=", ctx.organizationId)
      .executeTakeFirst();
    const values = {
      dsr_due_days: input.dsrDueDays,
      dsr_warning_days: input.dsrWarningDays,
      updated_by: ctx.userId,
      updated_at: deps.clock.now(),
    };
    await trx
      .insertInto("consent_org_settings")
      .values({ organization_id: ctx.organizationId, ...values })
      .onConflict((oc) => oc.column("organization_id").doUpdateSet(values))
      .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "consent.settings_updated",
      targetType: "consent_settings",
      targetId: ctx.organizationId,
      outcome: "success",
      before: before
        ? { dsrDueDays: before.dsr_due_days, dsrWarningDays: before.dsr_warning_days }
        : undefined,
      after: { dsrDueDays: input.dsrDueDays, dsrWarningDays: input.dsrWarningDays },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    return { dsrDueDays: input.dsrDueDays, dsrWarningDays: input.dsrWarningDays };
  });
}
