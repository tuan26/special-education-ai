import { sql } from "kysely";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import { assertCan, inStudentTx, VersionConflictError } from "./tx.ts";

/** Student code format and verification settings (T052, FR-002, FR-035; `student_settings.manage` = owner). */
type Deps = Pick<ServiceDeps, "db">;
type Meta = { ip: string; requestId: string };
export interface StudentSettingsView {
  codePrefix: string;
  codePadding: number;
  secondVerifierRequired: boolean;
  version: number;
}

const DEFAULTS: StudentSettingsView = {
  codePrefix: "HS",
  codePadding: 5,
  secondVerifierRequired: true,
  version: 0,
};

export async function getStudentSettings(deps: Deps, ctx: TenantContext): Promise<StudentSettingsView> {
  assertCan(ctx, "student_settings.manage");
  return inStudentTx(deps, ctx, async (trx) => {
    const r = await trx
      .selectFrom("student_org_settings")
      .select(["code_prefix", "code_padding", "second_verifier_required", "version"])
      .executeTakeFirst();
    return r
      ? {
          codePrefix: r.code_prefix,
          codePadding: r.code_padding,
          secondVerifierRequired: r.second_verifier_required,
          version: r.version,
        }
      : DEFAULTS;
  });
}

export async function updateStudentSettings(
  deps: Deps,
  ctx: TenantContext,
  input: StudentSettingsView,
  meta: Meta,
): Promise<StudentSettingsView> {
  assertCan(ctx, "student_settings.manage");
  return inStudentTx(deps, ctx, async (trx) => {
    // version 0 = "never saved" (defaults); the row is created on first save or on the first allocated code.
    await trx
      .insertInto("student_org_settings")
      .values({ organization_id: ctx.organizationId })
      .onConflict((oc) => oc.column("organization_id").doNothing())
      .execute();
    const r = await trx
      .updateTable("student_org_settings")
      .set({
        code_prefix: input.codePrefix,
        code_padding: input.codePadding,
        second_verifier_required: input.secondVerifierRequired,
        version: sql`version + 1`,
        updated_by: ctx.userId,
        updated_at: new Date(),
      })
      .where("organization_id", "=", ctx.organizationId)
      .where(sql<boolean>`(version = ${input.version} or (${input.version} = 0 and version = 1))`)
      .returning(["code_prefix", "code_padding", "second_verifier_required", "version"])
      .executeTakeFirst();
    if (!r) throw VersionConflictError();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "student.settings_updated",
      targetType: "student_settings",
      outcome: "success",
      after: { version: r.version },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    return {
      codePrefix: r.code_prefix,
      codePadding: r.code_padding,
      secondVerifierRequired: r.second_verifier_required,
      version: r.version,
    };
  });
}
