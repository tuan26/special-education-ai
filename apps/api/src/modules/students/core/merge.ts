import { sql } from "kysely";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { AppError, NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import { assertStudentLevel } from "../access/assert.ts";
import { appendTimelineEvent } from "../timeline/timeline.ts";
import { MERGE_PREVIEW_TTL_MS, signMergePreview, verifyMergePreview } from "./merge-token.ts";
import { assertCan, InvalidTransitionError, inStudentTx, isoDate, todayOf } from "./tx.ts";

/**
 * Merge duplicate profiles and delete a profile created by mistake (T051; FR-006, FR-064; founder D-35).
 *
 * Both go through narrow SECURITY DEFINER functions (migration 0026) because the data they touch is append-only /
 * immutable for every application role (timeline, revisions, consent records, verified health records):
 *   - `students_merge(source, target)` moves ALL child data to the kept profile; the source becomes "merged"
 *     (read-only, "Đã gộp vào [mã]"); parent links of moved relationships go back to `pending`;
 *   - `students_delete_mistaken(student)` deletes a profile ≤ 7 days old without dependent data.
 * The functions re-check role + per-child level themselves; this service checks first (404 + audited access.denied,
 * MFA via the matrix) and the route requires recent re-authentication (🔐). Audit: IDs, counts and reason codes only.
 */
type Deps = Pick<ServiceDeps, "db" | "clock">;
type Meta = { ip: string; requestId: string };

export const HasDependentDataError = (reasons: string[]) =>
  Object.assign(
    new AppError(
      409,
      "has_dependent_data",
      "Hồ sơ đã có dữ liệu phát sinh nên không thể xóa; hãy gộp hoặc để nghỉ",
    ),
    { errors: reasons.map((r) => ({ path: "dependent", message: r })) },
  );

function mapDefinerError(err: unknown): unknown {
  const e = err as { code?: string; detail?: string };
  if (e.code === "P0030") return InvalidTransitionError("Không thể gộp hai hồ sơ này");
  if (e.code === "P0032")
    return InvalidTransitionError("Chỉ xóa được hồ sơ tạo nhầm trong 7 ngày đầu và chưa bị gộp");
  if (e.code === "P0031") return HasDependentDataError((e.detail ?? "").split(",").filter(Boolean));
  if (e.code === "P0033") return MergePreviewStaleError();
  if (e.code === "P0034")
    return ValidationError([
      { path: `choices.${e.detail ?? ""}`, message: "Hãy chọn giá trị giữ lại cho trường này" },
    ]);
  return err;
}

export const MergePreviewRequiredError = () =>
  new AppError(409, "merge_preview_required", "Hãy xem trước trước khi gộp hai hồ sơ");
export const MergePreviewStaleError = () =>
  new AppError(
    409,
    "merge_preview_stale",
    "Dữ liệu của hai hồ sơ đã thay đổi hoặc bản xem trước đã hết hạn — hãy xem trước lại",
  );

/** Field order of the preview: identity fields first, then development domains (alphabetical code). */
const IDENTITY_FIELDS = [
  "full_name",
  "preferred_name",
  "date_of_birth",
  "gender",
  "home_language",
  "group_label",
  "admin_note",
] as const;
type FieldState = "same" | "kept" | "fill" | "conflict";
interface MergePlan {
  fingerprint: string;
  fields: Record<string, FieldState>;
  counts: Record<string, number>;
  guardians: {
    relationshipId: string;
    outcome: "move" | "merge";
    verificationLowered: boolean;
    restrictionKept: boolean;
  }[];
  assignments: {
    assignmentId: string;
    outcome: "move" | "duplicate" | "second_lead" | "no_role_in_branch";
  }[];
}

const clip = (v: string | null | undefined, max = 300): string | null => {
  const t = v?.trim();
  if (!t) return null;
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

async function checkBoth(deps: Pick<ServiceDeps, "db">, ctx: TenantContext, a: string, b: string) {
  assertCan(ctx, "student.merge");
  await assertStudentLevel(deps.db, ctx, a, "S1");
  await assertStudentLevel(deps.db, ctx, b, "S1");
}

/**
 * POST /students/{id}/merge-preview (T195, FR-006a): what merging `sourceId` INTO `mergeIntoId` would do. Field states
 * come from the database plan (`students_merge_preview`, the same routine the merge re-runs under lock); display
 * values are read here under RLS (S1 identity; a domain's text only when the caller may read S2 — else null).
 * `previewToken` = HMAC(organization, user, both ids, plan fingerprint, conflicting / fill fields, expiry 15 min).
 */
export async function previewMerge(
  deps: Pick<ServiceDeps, "db" | "clock" | "files">,
  ctx: TenantContext,
  sourceId: string,
  input: { mergeIntoId: string },
) {
  await checkBoth(deps, ctx, sourceId, input.mergeIntoId);
  try {
    return await inStudentTx(deps, ctx, async (trx) => {
      const { rows } = await sql<{
        plan: MergePlan;
      }>`select students_merge_preview(${sourceId}::uuid, ${input.mergeIntoId}::uuid) as plan`.execute(trx);
      const plan = rows[0]!.plan;
      const ids = [sourceId, input.mergeIntoId];
      const people = await trx
        .selectFrom("students as s")
        .innerJoin("branches as b", "b.id", "s.current_branch_id")
        .leftJoin("student_details as d", "d.student_id", "s.id")
        .select([
          "s.id",
          "s.student_code",
          "s.full_name",
          "s.preferred_name",
          "s.enrollment_status",
          "b.name as branch_name",
          "d.date_of_birth",
          "d.dob_precision",
          "d.gender",
          "d.home_language",
          "d.group_label",
          "d.admin_note",
        ])
        .where("s.id", "in", ids)
        .execute();
      const src = people.find((p) => p.id === sourceId);
      const dst = people.find((p) => p.id === input.mergeIntoId);
      if (!src || !dst) throw NotFoundError();
      const domains = await trx
        .selectFrom("development_profile_domains")
        .select([
          "student_id",
          "domain_code",
          "data_state",
          "current_description",
          "does_well",
          "difficulties",
        ])
        .where("student_id", "in", ids)
        .execute();
      const identity = (p: typeof src, f: (typeof IDENTITY_FIELDS)[number]): string | null => {
        switch (f) {
          case "date_of_birth": {
            const d = isoDate(p.date_of_birth);
            return d ? (p.dob_precision === "month" ? d.slice(0, 7) : d) : null;
          }
          case "gender":
            return p.gender && p.gender !== "unspecified" ? p.gender : null;
          default:
            return clip(p[f]);
        }
      };
      const domainValue = (studentId: string, code: string): string | null => {
        const d = domains.find((x) => x.student_id === studentId && x.domain_code === code);
        if (!d || d.data_state !== "has_data") return null;
        return clip(d.current_description ?? d.does_well ?? d.difficulties);
      };
      const domainKeys = Object.keys(plan.fields)
        .filter((k) => k.startsWith("domain."))
        .sort();
      const fields = [...IDENTITY_FIELDS, ...domainKeys]
        .filter((f) => plan.fields[f] !== undefined)
        .map((f) => {
          const isDomain = f.startsWith("domain.");
          const code = f.slice("domain.".length);
          return {
            field: f,
            state: plan.fields[f]!,
            keptValue: isDomain
              ? domainValue(dst.id, code)
              : identity(dst, f as (typeof IDENTITY_FIELDS)[number]),
            mergedValue: isDomain
              ? domainValue(src.id, code)
              : identity(src, f as (typeof IDENTITY_FIELDS)[number]),
          };
        })
        .filter((f) => !(f.state === "same" && f.keptValue === null && f.mergedValue === null));

      const relIds = plan.guardians.map((g) => g.relationshipId);
      const rels = relIds.length
        ? await trx
            .selectFrom("guardian_relationships as r")
            .innerJoin("guardians as g", "g.id", "r.guardian_id")
            .select(["r.id", "g.full_name"])
            .where("r.id", "in", relIds)
            .execute()
        : [];
      const asgIds = plan.assignments.map((a) => a.assignmentId);
      const asg = asgIds.length
        ? await trx
            .selectFrom("student_assignments as a")
            .innerJoin("memberships as m", "m.id", "a.membership_id")
            .innerJoin("users as u", "u.id", "m.user_id")
            .select(["a.id", "a.care_role", "u.display_name"])
            .where("a.id", "in", asgIds)
            .execute()
        : [];
      const now = deps.clock.now();
      const exp = now.getTime() + MERGE_PREVIEW_TTL_MS;
      const conflicts = fields.filter((f) => f.state === "conflict").map((f) => f.field);
      const fills = fields.filter((f) => f.state === "fill").map((f) => f.field);
      // Fields the plan has but the caller could not display still count (the merge function decides).
      for (const [k, st] of Object.entries(plan.fields)) {
        if (st === "conflict" && !conflicts.includes(k)) conflicts.push(k);
        if (st === "fill" && !fills.includes(k)) fills.push(k);
      }
      const summary = (p: typeof src) => ({
        id: p.id,
        studentCode: p.student_code,
        fullName: p.full_name,
        branchName: p.branch_name,
        status: p.enrollment_status,
      });
      const { consentRecords = 0, ...history } = plan.counts;
      return {
        kept: summary(dst),
        merged: summary(src),
        fields,
        history,
        guardians: plan.guardians.map((g) => ({
          ...g,
          guardianName: rels.find((r) => r.id === g.relationshipId)?.full_name ?? null,
        })),
        consentRecords,
        assignments: plan.assignments.map((a) => {
          const row = asg.find((x) => x.id === a.assignmentId);
          return {
            assignmentId: a.assignmentId,
            memberName: row?.display_name ?? null,
            careRole: row?.care_role ?? "teacher",
            outcome: a.outcome,
          };
        }),
        previewToken: signMergePreview(deps.files.signingKey, {
          o: ctx.organizationId,
          u: ctx.userId,
          s: sourceId,
          t: input.mergeIntoId,
          f: plan.fingerprint,
          c: conflicts,
          fill: fills,
          exp,
        }),
        expiresAt: new Date(exp).toISOString(),
      };
    });
  } catch (err) {
    throw mapDefinerError(err);
  }
}

/**
 * POST /students/{id}/merge (T051 + T195; FR-006, FR-006a, D-35, D-40): `sourceId` is merged INTO `mergeIntoId`.
 * Requires a fresh preview token of the same person; every conflicting field needs a choice; proposed fills are
 * applied unless listed in `skipFill`. The definer function locks both rows and refuses when anything changed since
 * the preview (409 merge_preview_stale). Audit: IDs, counts, reason code and field NAMES only — never values.
 */
export async function mergeStudents(
  deps: Pick<ServiceDeps, "db" | "clock" | "files">,
  ctx: TenantContext,
  sourceId: string,
  input: {
    mergeIntoId: string;
    reason: string;
    previewToken?: string | undefined;
    choices?: Record<string, "kept" | "merged"> | undefined;
    skipFill?: string[] | undefined;
  },
  meta: Meta,
) {
  await checkBoth(deps, ctx, sourceId, input.mergeIntoId);
  if (!input.previewToken) throw MergePreviewRequiredError();
  const grant = verifyMergePreview(deps.files.signingKey, input.previewToken, deps.clock.now());
  if (
    !grant ||
    grant.o !== ctx.organizationId ||
    grant.u !== ctx.userId ||
    grant.s !== sourceId ||
    grant.t !== input.mergeIntoId
  )
    throw MergePreviewStaleError();
  const choices = input.choices ?? {};
  const missing = grant.c.filter((f) => choices[f] !== "kept" && choices[f] !== "merged");
  if (missing.length)
    throw ValidationError(
      missing.map((f) => ({ path: `choices.${f}`, message: "Hãy chọn giá trị giữ lại cho trường này" })),
    );
  const skip = new Set(input.skipFill ?? []);
  const dbChoices: Record<string, "source" | "target"> = {};
  for (const f of grant.c) dbChoices[f] = choices[f] === "merged" ? "source" : "target";
  for (const f of grant.fill) dbChoices[f] = skip.has(f) ? "target" : "source";
  try {
    return await inStudentTx(deps, ctx, async (trx) => {
      const rows = await trx
        .selectFrom("students")
        .select(["id", "current_branch_id", "enrollment_status", "version"])
        .where("id", "in", [sourceId, input.mergeIntoId])
        .execute();
      const src = rows.find((r) => r.id === sourceId);
      const dst = rows.find((r) => r.id === input.mergeIntoId);
      if (!src || !dst) throw NotFoundError();
      const { rows: out } = await sql<{
        res: { moved: Record<string, number>; fields: Record<string, "source" | "target"> };
      }>`select students_merge(${sourceId}::uuid, ${input.mergeIntoId}::uuid, ${JSON.stringify(dbChoices)}::jsonb,
           ${grant.f}) as res`.execute(trx);
      const moved = out[0]?.res.moved ?? {};
      const applied = out[0]?.res.fields ?? {};
      const takenFromMerged = Object.keys(applied).filter((k) => applied[k] === "source");
      const keptOwn = Object.keys(applied).filter((k) => applied[k] === "target");
      const base = {
        organizationId: ctx.organizationId,
        actorType: "user" as const,
        actorUserId: ctx.userId,
        targetType: "student",
        outcome: "success" as const,
        reason: input.reason,
        ipAddress: meta.ip,
        requestId: meta.requestId,
      };
      await recordAudit(trx, {
        ...base,
        branchId: src.current_branch_id,
        action: "student.merged",
        targetId: sourceId,
        before: { status: src.enrollment_status, version: src.version },
        after: { status: "merged", mergedIntoId: input.mergeIntoId, version: src.version + 1 },
      });
      await recordAudit(trx, {
        ...base,
        branchId: dst.current_branch_id,
        action: "student.merged",
        targetId: input.mergeIntoId,
        after: {
          source: "merge_target",
          count: Object.entries(moved)
            .filter(([k]) => !MERGE_EFFECT_KEYS.has(k))
            .reduce((a, [, b]) => a + b, 0),
          movedCounts: moved,
          takenFromMerged,
          keptOwn,
          skippedFill: grant.fill.filter((f) => skip.has(f)),
        },
      });
      await appendTimelineEvent(trx, ctx, {
        type: "student.profile.merged",
        studentId: input.mergeIntoId,
        occurredOn: todayOf(deps.clock.now()),
        source: "SYSTEM",
        refType: "student",
        refId: sourceId,
      });
      return { mergedId: sourceId, mergedIntoId: input.mergeIntoId, moved, takenFromMerged };
    });
  } catch (err) {
    throw mapDefinerError(err);
  }
}

/** Effect counters returned with the moved counts (not rows moved). */
const MERGE_EFFECT_KEYS = new Set([
  "verificationLowered",
  "restrictionKept",
  "guardiansMerged",
  "assignmentsEnded",
]);

export async function deleteMistakenStudent(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  input: { reason: string },
  meta: Meta,
): Promise<void> {
  assertCan(ctx, "student.delete_mistaken");
  await assertStudentLevel(deps.db, ctx, id, "S1");
  try {
    await inStudentTx(deps, ctx, async (trx) => {
      const s = await trx
        .selectFrom("students")
        .select(["current_branch_id", "enrollment_status", "version"])
        .where("id", "=", id)
        .executeTakeFirst();
      if (!s) throw NotFoundError();
      await sql`select students_delete_mistaken(${id}::uuid)`.execute(trx);
      // The child no longer exists: the audit event keeps only its ID, branch and the reason code (FR-064).
      await recordAudit(trx, {
        organizationId: ctx.organizationId,
        branchId: s.current_branch_id,
        actorType: "user",
        actorUserId: ctx.userId,
        action: "student.deleted",
        targetType: "student",
        targetId: id,
        outcome: "success",
        before: { status: s.enrollment_status, version: s.version },
        reason: input.reason,
        ipAddress: meta.ip,
        requestId: meta.requestId,
      });
    });
  } catch (err) {
    throw mapDefinerError(err);
  }
}
