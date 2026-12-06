import type { Transaction } from "kysely";
import type { DB } from "../../../db/types.ts";
import { NotFoundError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import { assertStudentLevel } from "../access/assert.ts";
import { inStudentTx } from "../core/tx.ts";
import type { Deps, Meta } from "./tx.ts";

/**
 * Shared revisions (T106, FR-041; data-model `record_revisions`, append-only). Every save of a development domain,
 * a structured item or a shared recommendation writes the full business snapshot (never S3 data); the history
 * screen compares consecutive snapshots as added / removed / changed fields. Reading follows the snapshot's own
 * sensitivity under RLS (S2F revisions are invisible to teachers).
 */
export type RevisionTarget = "development_domain" | "profile_item" | "shared_recommendation";

export async function writeRevision(
  trx: Transaction<DB>,
  ctx: Pick<TenantContext, "organizationId" | "userId">,
  r: {
    studentId: string;
    targetType: RevisionTarget;
    targetId: string;
    revisionNo: number;
    sensitivity: "S2" | "S2F";
    snapshot: Record<string, unknown>;
    sourceCode?: string | null;
  },
): Promise<void> {
  const snapshot = Object.fromEntries(Object.entries(r.snapshot).filter(([, v]) => v !== undefined));
  await trx
    .insertInto("record_revisions")
    .values({
      id: newId(),
      organization_id: ctx.organizationId,
      student_id: r.studentId,
      target_type: r.targetType,
      target_id: r.targetId,
      revision_no: r.revisionNo,
      sensitivity: r.sensitivity,
      snapshot: JSON.stringify(snapshot),
      source_code: r.sourceCode ?? null,
      changed_by: ctx.userId,
    })
    .execute();
}

export type DiffEntry = { field: string; change: "added" | "removed" | "changed" };

/** Field-level comparison of two snapshots (FR-041 "thêm/bớt/sửa"). */
export function diffSnapshots(
  prev: Record<string, unknown> | null,
  next: Record<string, unknown>,
): DiffEntry[] {
  const out: DiffEntry[] = [];
  const empty = (v: unknown) => v === undefined || v === null || v === "";
  const keys = new Set([...Object.keys(prev ?? {}), ...Object.keys(next)]);
  for (const k of [...keys].sort()) {
    const a = prev?.[k];
    const b = next[k];
    if (empty(a) && !empty(b)) out.push({ field: k, change: "added" });
    else if (!empty(a) && empty(b)) out.push({ field: k, change: "removed" });
    else if (!empty(a) && JSON.stringify(a) !== JSON.stringify(b)) out.push({ field: k, change: "changed" });
  }
  return out;
}

export async function listRevisions(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  q: { targetType: RevisionTarget; targetId: string },
) {
  if (!can(ctx, "profile.read").allowed) throw NotFoundError();
  await assertStudentLevel(deps.db, ctx, studentId, "S2");
  return inStudentTx(deps, ctx, async (trx) => {
    const rows = await trx
      .selectFrom("record_revisions as r")
      .leftJoin("users as u", "u.id", "r.changed_by")
      .select(["r.revision_no", "r.snapshot", "r.changed_at", "r.source_code", "u.display_name"])
      .where("r.student_id", "=", studentId)
      .where("r.target_type", "=", q.targetType)
      .where("r.target_id", "=", q.targetId)
      .orderBy("r.revision_no")
      .execute();
    let prev: Record<string, unknown> | null = null;
    const items = rows.map((r) => {
      const snap = (typeof r.snapshot === "string" ? JSON.parse(r.snapshot) : r.snapshot) as Record<
        string,
        unknown
      >;
      const item = {
        revisionNo: r.revision_no,
        changedAt: new Date(r.changed_at).toISOString(),
        ...(r.display_name ? { changedByName: r.display_name } : {}),
        ...(r.source_code ? { sourceCode: r.source_code } : {}),
        snapshot: snap,
        diff: diffSnapshots(prev, snap),
      };
      prev = snap;
      return item;
    });
    return { items: items.reverse() };
  });
}

/** Audit helper of the records services: target = the child, branch = the child's branch now, IDs/codes only. */
export async function auditStudent(
  trx: Transaction<DB>,
  ctx: TenantContext,
  meta: Meta,
  action: string,
  studentId: string,
  after: Record<string, unknown>,
): Promise<void> {
  const s = await trx
    .selectFrom("students")
    .select("current_branch_id")
    .where("id", "=", studentId)
    .executeTakeFirst();
  await recordAudit(trx, {
    organizationId: ctx.organizationId,
    branchId: s?.current_branch_id ?? null,
    actorType: "user",
    actorUserId: ctx.userId,
    action,
    targetType: "student",
    targetId: studentId,
    outcome: "success",
    after,
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
}
