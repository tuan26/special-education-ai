import { sql } from "kysely";
import type { TenantContext } from "../../authz/index.ts";
import { can } from "../../authz/index.ts";
import { recordAudit } from "../../audit/index.ts";
import { NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { isPurposeCode, PURPOSE_CODES, type PurposeCode } from "../domain/purposes.ts";
import { getConsentStates } from "./gate.ts";
import { assertRole, auditDenied, type Deps, inConsentTx, isoDate, type Meta } from "./tx.ts";

/**
 * Purposes catalog and consent form versions (T079, FR-015, FR-019; data-model consent_purposes,
 * consent_form_versions). Texts stay "MẪU — CHƯA DUYỆT PHÁP LÝ" (`is_sample`, `legal_status = sample`) until NB-03
 * provides the approved wording; the API never claims legal compliance. A new version supersedes the previous ones;
 * consents given under an older version stay valid (FR-019) and can be listed to ask again if NB-03 requires it.
 */
export async function listPurposes(deps: Deps, ctx: TenantContext) {
  return inConsentTx(deps.db, ctx, async (trx) => {
    const rows = await trx
      .selectFrom("consent_purposes")
      .select(["code", "version", "title_vi", "description_vi", "legal_status", "is_ai_processing"])
      .orderBy("code")
      .orderBy("version")
      .execute();
    return {
      items: rows.map((r) => ({
        code: r.code as PurposeCode,
        version: r.version,
        titleVi: r.title_vi,
        descriptionVi: r.description_vi,
        legalStatus: r.legal_status as "sample" | "approved",
        isAiProcessing: r.is_ai_processing,
      })),
    };
  });
}

const parseRefs = (v: unknown) => {
  const arr = typeof v === "string" ? (JSON.parse(v) as unknown) : v;
  return (Array.isArray(arr) ? arr : []).filter(
    (x): x is { code: PurposeCode; version: number } => !!x && isPurposeCode((x as { code: unknown }).code),
  );
};

/** Managers (anyone who records consent, or the owner) read the form versions. */
async function assertFormReader(deps: Deps, ctx: TenantContext) {
  if (can(ctx, "consent.record").allowed || can(ctx, "consent.form.manage").allowed) return;
  await assertRole(deps.db, ctx, "consent.form.manage");
}

export async function listFormVersions(deps: Deps, ctx: TenantContext) {
  await assertFormReader(deps, ctx);
  return inConsentTx(deps.db, ctx, async (trx) => {
    const rows = await trx
      .selectFrom("consent_form_versions")
      .selectAll()
      .where("organization_id", "=", ctx.organizationId)
      .orderBy("effective_from", "desc")
      .orderBy("created_at", "desc")
      .execute();
    return {
      items: rows.map((r) => ({
        id: r.id,
        versionLabel: r.version_label,
        bodyText: r.body_text,
        purposeVersions: parseRefs(r.purpose_versions),
        isSample: r.is_sample,
        effectiveFrom: isoDate(r.effective_from)!,
        supersededAt: r.superseded_at ? new Date(r.superseded_at).toISOString() : null,
        createdAt: new Date(r.created_at).toISOString(),
      })),
    };
  });
}

export async function createFormVersion(
  deps: Deps,
  ctx: TenantContext,
  input: {
    versionLabel: string;
    bodyText: string;
    purposeVersions: { code: PurposeCode; version: number }[];
    effectiveFrom: string;
    isSample: boolean;
  },
  meta: Meta,
) {
  await assertRole(deps.db, ctx, "consent.form.manage");
  return inConsentTx(deps.db, ctx, async (trx) => {
    for (const p of input.purposeVersions) {
      const ok = await trx
        .selectFrom("consent_purposes")
        .select("code")
        .where("code", "=", p.code)
        .where("version", "=", p.version)
        .executeTakeFirst();
      if (!ok)
        throw ValidationError([
          { path: "purposeVersions", message: `Không có ${p.code} phiên bản ${p.version}` },
        ]);
    }
    const id = newId();
    await trx
      .updateTable("consent_form_versions")
      .set({ superseded_at: sql<Date>`now()` })
      .where("organization_id", "=", ctx.organizationId)
      .where("superseded_at", "is", null)
      .execute();
    await trx
      .insertInto("consent_form_versions")
      .values({
        id,
        organization_id: ctx.organizationId,
        version_label: input.versionLabel.trim(),
        body_text: input.bodyText,
        purpose_versions: JSON.stringify(input.purposeVersions),
        is_sample: input.isSample,
        effective_from: input.effectiveFrom,
        created_by: ctx.userId,
      })
      .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "consent.form_version_created",
      targetType: "consent_form_version",
      targetId: id,
      outcome: "success",
      after: {
        versionLabel: input.versionLabel.trim(),
        effectiveFrom: input.effectiveFrom,
        purposes: input.purposeVersions.map((p) => `${p.code}:${p.version}`).join(","),
        status: input.isSample ? "sample" : "approved",
      },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    return { id };
  });
}

/**
 * GET /consent/outdated (FR-019): children (in the caller's scope) whose CURRENT granted consent for a purpose was
 * given under a form version other than `formVersionId` (default: the newest non-superseded version).
 * Owner / branch manager only. Candidates come from the S1-visible consent records; the effective state of each
 * candidate is then read through the gate (TS/SQL cross-check), so only consents that still count are listed.
 */
export async function listOutdatedConsents(deps: Deps, ctx: TenantContext, formVersionId?: string) {
  if (ctx.activeRole !== "owner" && ctx.activeRole !== "branch_manager") {
    await auditDenied(deps.db, ctx, null, "consent.outdated");
    throw NotFoundError();
  }
  await assertRole(deps.db, ctx, "consent.read_state");
  const base = await inConsentTx(deps.db, ctx, async (trx) => {
    const current = formVersionId
      ? await trx
          .selectFrom("consent_form_versions")
          .select(["id"])
          .where("id", "=", formVersionId)
          .where("organization_id", "=", ctx.organizationId)
          .executeTakeFirst()
      : await trx
          .selectFrom("consent_form_versions")
          .select(["id"])
          .where("organization_id", "=", ctx.organizationId)
          .where("superseded_at", "is", null)
          .orderBy("created_at", "desc")
          .executeTakeFirst();
    if (!current)
      return {
        current: null,
        candidates: [] as { id: string; name: string; branch: string; syn: boolean }[],
      };
    const candidates = await trx
      .selectFrom("consent_records as r")
      .innerJoin("students as s", "s.id", "r.student_id")
      .select(["s.id", "s.full_name", "s.current_branch_id", "s.is_synthetic"])
      .where("r.kind", "=", "decision")
      .where("r.form_version_id", "<>", current.id)
      .distinct()
      .orderBy("s.full_name")
      .limit(500)
      .execute();
    return {
      current: current.id,
      candidates: candidates.map((c) => ({
        id: c.id,
        name: c.full_name,
        branch: c.current_branch_id,
        syn: c.is_synthetic,
      })),
    };
  });
  if (!base.current) return { currentFormVersionId: null, items: [] };
  const labels = await inConsentTx(deps.db, ctx, (trx) =>
    trx
      .selectFrom("consent_form_versions")
      .select(["id", "version_label"])
      .where("organization_id", "=", ctx.organizationId)
      .execute(),
  );
  const labelOf = new Map(labels.map((l) => [l.id, l.version_label]));
  const items = [];
  for (const c of base.candidates) {
    const states = await getConsentStates(deps.db, ctx, c.id).catch(() => null);
    if (!states) continue;
    const byForm = new Map<string, PurposeCode[]>();
    for (const p of PURPOSE_CODES) {
      const s = states[p];
      if (s.state === "granted" && s.formVersionId && s.formVersionId !== base.current)
        byForm.set(s.formVersionId, [...(byForm.get(s.formVersionId) ?? []), p]);
    }
    for (const [fv, purposes] of byForm)
      items.push({
        studentId: c.id,
        displayName: c.name,
        branchId: c.branch,
        isSynthetic: c.syn,
        formVersionId: fv,
        formVersionLabel: labelOf.get(fv) ?? "",
        purposes,
      });
  }
  return { currentFormVersionId: base.current, items };
}
