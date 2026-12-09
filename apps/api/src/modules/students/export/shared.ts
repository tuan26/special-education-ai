import { type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import type { ExportOptions, ExportSubject, ScopeStamp } from "../../platform/index.ts";

/**
 * Helpers shared by the 002 exporters (T153–T155). Every query runs in the requester's transaction (job with the
 * signed active role), so per-child RLS decides which children and which rows appear (a branch manager gets only their
 * branch; S3 never appears in lists). Labels are Vietnamese; synthetic children carry "GIẢ LẬP" (FR-069).
 */
export const SYNTHETIC_LABEL = "GIẢ LẬP";
export const PURPOSES = [
  "M1_EDUCATION_RECORD",
  "M2_HEALTH_RECORD",
  "M3_CHILD_PHOTO",
  "M4_GUARDIAN_ONLINE_SHARING",
  "M5_AI_PROCESSING",
] as const;
export const PURPOSE_LABEL: Record<(typeof PURPOSES)[number], string> = {
  M1_EDUCATION_RECORD: "Hồ sơ giáo dục",
  M2_HEALTH_RECORD: "Hồ sơ sức khỏe",
  M3_CHILD_PHOTO: "Ảnh của trẻ",
  M4_GUARDIAN_ONLINE_SHARING: "Chia sẻ trực tuyến với phụ huynh",
  M5_AI_PROCESSING: "Xử lý bằng AI",
};
export const CONSENT_LABEL: Record<string, string> = {
  granted: "Đồng ý",
  refused: "Từ chối",
  withdrawn: "Đã rút",
  conflict: "Mâu thuẫn",
  none: "Chưa có",
};
export const STATUS_LABEL: Record<string, string> = {
  intake: "Tiếp nhận",
  active: "Đang học",
  paused: "Tạm nghỉ",
  withdrawn: "Đã nghỉ",
  merged: "Đã gộp",
};
export const GENDER_LABEL: Record<string, string> = {
  female: "Nữ",
  male: "Nam",
  other: "Khác",
  unspecified: "Không ghi",
};
export const RELATION_LABEL: Record<string, string> = {
  mother: "Mẹ",
  father: "Cha",
  grandparent: "Ông/bà",
  sibling: "Anh/chị",
  legal_guardian: "Người giám hộ hợp pháp",
  other_caregiver: "Người chăm sóc khác",
};
export const RELATION_STATUS_LABEL: Record<string, string> = {
  active: "Hiệu lực",
  restricted: "Hạn chế",
  ended: "Đã kết thúc",
};
export const CARE_ROLE_LABEL: Record<string, string> = {
  lead_teacher: "Giáo viên phụ trách",
  teacher: "Giáo viên",
  lead_specialist: "Chuyên gia phụ trách",
  consulting_specialist: "Chuyên gia tư vấn",
};
export const DOMAIN_LABEL: Record<string, string> = {
  COMMUNICATION: "Giao tiếp",
  SOCIAL_INTERACTION: "Tương tác xã hội",
  PLAY_ENGAGEMENT: "Chơi và tham gia",
  SELF_CARE: "Tự phục vụ",
  MOTOR: "Vận động",
  LEARNING_SKILLS: "Kỹ năng học tập",
  EMOTION_REGULATION: "Điều hòa cảm xúc",
  ADAPTIVE: "Thích ứng",
  SENSORY: "Cảm giác",
};
export const DATA_STATE_LABEL: Record<string, string> = {
  has_data: "Có dữ liệu",
  unknown: "Chưa rõ",
  not_assessed: "Chưa đánh giá",
  no_data: "Chưa có dữ liệu",
};

export const yesNo = (v: boolean) => (v ? "Có" : "Không");
export const dateText = (v: Date | string | null | undefined): string => {
  if (v == null) return "";
  if (typeof v === "string") return v.slice(0, 10);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
};

/** Children the requester can see in the export (S0 rows under RLS), with their branch name. */
/** Children visible to the caller (RLS), optionally narrowed to one branch (POST /exports `branchId?`). */
export async function visibleChildren(trx: Transaction<DB>, branchId?: string) {
  let q = trx
    .selectFrom("students as s")
    .innerJoin("branches as b", "b.id", "s.current_branch_id")
    .select([
      "s.id",
      "s.student_code",
      "s.full_name",
      "s.preferred_name",
      "s.birth_month",
      "s.enrollment_status",
      "s.is_synthetic",
      "s.current_branch_id",
      "b.code as branch_code",
      "b.name as branch_name",
    ])
    .where("s.enrollment_status", "<>", "merged");
  if (branchId) q = q.where("s.current_branch_id", "=", branchId);
  return q.orderBy("b.name").orderBy("s.student_code").execute();
}

export async function consentStateOf(
  trx: Transaction<DB>,
  studentId: string,
  purpose: string,
): Promise<string> {
  const r = await sql<{
    s: string;
  }>`select consent_purpose_state(${studentId}::uuid, ${purpose}) as s`.execute(trx);
  return r.rows[0]?.s ?? "none";
}

/**
 * One audit event per child contained in a list export (target = the child, branch = its branch now), so the child's
 * "Lịch sử truy cập" shows the export (US9 Independent Test). Uses the 001 action `export.requested` with the export
 * key as reason; only IDs (FR-076).
 */
export async function auditChildrenIncluded(
  trx: Transaction<DB>,
  ctx: TenantContext,
  exportKey: string,
  children: { id: string; current_branch_id: string }[],
): Promise<void> {
  const exportId = /^job:([0-9a-f-]{36})$/.exec(ctx.requestId ?? "")?.[1];
  for (const c of children)
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: c.current_branch_id,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "export.requested",
      targetType: "student",
      targetId: c.id,
      outcome: "success",
      reason: exportKey,
      ...(exportId ? { after: { exportId } } : {}),
      requestId: ctx.requestId ?? null,
    });
}

/**
 * 002 T193 (FR-065a) — per-child part of the export scope stamp. `stamp`: the children of the file (same selection as
 * visibleChildren, under the requester's RLS) with the levels the content used for each, i.e. their current levels
 * intersected with the levels the export reads. `covered`: at every later stage, each child must still give the
 * requester at least those levels (role scope covers the child's current branch, consent basis still there — the
 * FR-018c rules live in app_student_levels). A child that left the scope, was deleted or lost a level → not covered.
 */
export function childSubjects(levelsRead: readonly string[]) {
  return {
    async stamp(trx: Transaction<DB>, _ctx: TenantContext, options: ExportOptions): Promise<ExportSubject[]> {
      let q = trx
        .selectFrom("students as s")
        .select((eb) => ["s.id", eb.fn<string[]>("app_student_levels", [eb.ref("s.id")]).as("l")])
        .where("s.enrollment_status", "<>", "merged");
      if (options.branchId) q = q.where("s.current_branch_id", "=", options.branchId);
      const rows = await q.orderBy("s.id").execute();
      return rows.map((r) => ({ id: r.id, levels: levelsRead.filter((x) => r.l.includes(x)) }));
    },
    async covered(trx: Transaction<DB>, _ctx: TenantContext, stamp: ScopeStamp): Promise<boolean> {
      const subjects = stamp.subjects;
      if (!subjects) return false; // a ready student export always carries its children (fail closed)
      if (subjects.length === 0) return true;
      const r = await sql<{ id: string; l: string[] }>`
        select x.id, app_student_levels(x.id) as l from unnest(${subjects.map((s) => s.id)}::uuid[]) as x(id)`.execute(
        trx,
      );
      const now = new Map(r.rows.map((row) => [row.id, row.l]));
      return subjects.every((s) => {
        const l = now.get(s.id) ?? [];
        return l.includes("S0") && s.levels.every((x) => l.includes(x));
      });
    },
  };
}
