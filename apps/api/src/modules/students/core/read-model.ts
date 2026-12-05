import { type Expression, type RawBuilder, type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { TenantContext } from "../../authz/index.ts";
import type { AccessLevel } from "../access/levels.ts";

/**
 * Read model shared by the list, the detail page and the create/update responses (T048, T053, T055).
 * Rule (contracts §Quy ước): fields the caller has no level for are ABSENT. Every query runs under RLS in the caller's
 * transaction, so a sub-query only ever counts rows the caller may see.
 */
export type CompletenessGroup =
  | "guardian_with_authority"
  | "consent_m1"
  | "assignees"
  | "safety_notes"
  | "strength"
  | "interest"
  | "support_need"
  | "development_domains";

/** FR-043a groups and the level needed to see each one ("người xem chỉ thấy nhóm mình có quyền"). */
export const COMPLETENESS_GROUPS: readonly { group: CompletenessGroup; level: AccessLevel }[] = [
  { group: "guardian_with_authority", level: "S1" },
  { group: "consent_m1", level: "S1" },
  { group: "assignees", level: "S0" },
  { group: "safety_notes", level: "S2" },
  { group: "strength", level: "S2" },
  { group: "interest", level: "S2" },
  { group: "support_need", level: "S2" },
  { group: "development_domains", level: "S2" },
];

const ACTION_HINT: Record<CompletenessGroup, string> = {
  guardian_with_authority: "Thêm và xác minh người giám hộ có thẩm quyền đồng ý",
  consent_m1: "Ghi nhận đồng ý mục đích Hồ sơ giáo dục (M1)",
  assignees: "Phân công giáo viên và chuyên gia phụ trách",
  safety_notes: 'Thêm lưu ý an toàn hoặc xác nhận "Không có lưu ý"',
  strength: "Thêm ít nhất 1 điểm mạnh",
  interest: "Thêm ít nhất 1 sở thích",
  support_need: "Thêm ít nhất 1 nhu cầu hỗ trợ",
  development_domains: "Cập nhật ít nhất 3/9 lĩnh vực phát triển",
};

const item = (id: Expression<string>, kind: string) =>
  sql<boolean>`exists (select 1 from student_profile_items i where i.student_id = ${id} and i.kind = ${kind}
    and i.status = 'active')`;

/** One boolean expression per group, evaluated under RLS for the child `id` (a column reference or a value). */
export function completenessExpr(id: Expression<string>): Record<CompletenessGroup, RawBuilder<boolean>> {
  return {
    guardian_with_authority: sql<boolean>`exists (select 1 from guardian_relationships r where r.student_id = ${id}
      and r.status = 'active' and r.has_consent_authority and r.verification_status = 'verified')`,
    consent_m1: sql<boolean>`consent_purpose_state(${id}, 'M1_EDUCATION_RECORD') = 'granted'`,
    assignees: sql<boolean>`(exists (select 1 from student_assignments a where a.student_id = ${id}
        and a.ends_on is null and a.care_role in ('lead_teacher', 'teacher'))
      and exists (select 1 from student_assignments a where a.student_id = ${id}
        and a.ends_on is null and a.care_role in ('lead_specialist', 'consulting_specialist')))`,
    safety_notes: sql<boolean>`(${item(id, "safety_note")} or exists (select 1 from student_profile_section_states ss
      where ss.student_id = ${id} and ss.section_code = 'safety_notes' and ss.state = 'none_confirmed'))`,
    strength: item(id, "strength"),
    interest: item(id, "interest"),
    support_need: item(id, "support_need"),
    development_domains: sql<boolean>`((select count(*) from development_profile_domains d where d.student_id = ${id}
      and d.data_state <> 'no_data') >= 3)`,
  };
}

export interface Completeness {
  done: number;
  total: 8;
  missing: { group: CompletenessGroup; actionHint: string }[];
}

export function completenessOf(
  values: Partial<Record<CompletenessGroup, boolean | null>>,
  levels: ReadonlySet<AccessLevel>,
): Completeness {
  let done = 0;
  const missing: Completeness["missing"] = [];
  for (const g of COMPLETENESS_GROUPS) {
    if (!levels.has(g.level)) continue;
    if (values[g.group]) done++;
    else missing.push({ group: g.group, actionHint: ACTION_HINT[g.group] });
  }
  return { done, total: 8, missing };
}

export type StudentTab =
  "overview" | "guardians" | "external_records" | "development" | "strengths_needs" | "history" | "documents";

/** FR-083a: tabs without permission are hidden entirely. Teachers see guardians as the primary-contact view. */
export function tabsFor(
  levels: ReadonlySet<AccessLevel>,
  ctx: Pick<TenantContext, "activeRole">,
): StudentTab[] {
  const tabs: StudentTab[] = ["overview"];
  if (levels.has("S1") || (ctx.activeRole === "teacher" && levels.has("S2"))) tabs.push("guardians");
  if (levels.has("S3M")) tabs.push("external_records");
  if (levels.has("S2")) tabs.push("development", "strengths_needs");
  if (levels.has("S1") || levels.has("S2")) tabs.push("history", "documents");
  return tabs;
}

export interface AssigneeRef {
  membershipId: string;
  displayName: string;
  careRole: "lead_teacher" | "teacher" | "lead_specialist" | "consulting_specialist";
}

/** Active assignments (S0 visible) with the member's display name, for several children at once. */
export async function loadAssignees(
  trx: Transaction<DB>,
  studentIds: readonly string[],
): Promise<Map<string, AssigneeRef[]>> {
  const out = new Map<string, AssigneeRef[]>();
  if (studentIds.length === 0) return out;
  const rows = await trx
    .selectFrom("student_assignments as a")
    .innerJoin("memberships as m", "m.id", "a.membership_id")
    .innerJoin("users as u", "u.id", "m.user_id")
    .select(["a.student_id", "a.membership_id", "a.care_role", "u.display_name"])
    .where("a.student_id", "in", studentIds)
    .where("a.ends_on", "is", null)
    .orderBy("a.care_role")
    .orderBy("u.display_name")
    .execute();
  for (const r of rows) {
    const list = out.get(r.student_id) ?? [];
    list.push({ membershipId: r.membership_id, displayName: r.display_name, careRole: r.care_role });
    out.set(r.student_id, list);
  }
  return out;
}
