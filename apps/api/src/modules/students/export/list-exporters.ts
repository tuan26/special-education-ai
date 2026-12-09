import type { Transaction } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { TenantContext } from "../../authz/index.ts";
import type { ExportOptions, Sheet } from "../../platform/index.ts";
import {
  auditChildrenIncluded,
  CARE_ROLE_LABEL,
  childSubjects,
  CONSENT_LABEL,
  consentStateOf,
  DATA_STATE_LABEL,
  dateText,
  DOMAIN_LABEL,
  GENDER_LABEL,
  PURPOSE_LABEL,
  PURPOSES,
  RELATION_LABEL,
  RELATION_STATUS_LABEL,
  STATUS_LABEL,
  SYNTHETIC_LABEL,
  visibleChildren,
  yesNo,
} from "./shared.ts";

/**
 * List exporters (T153, FR-065, FR-068): `students.list|guardians|enrollments|assignments|consents|profile`, CSV/XLSX
 * through the 001 export frame (re-auth + MFA at the route/policy, 24 h, requester-only download, formula injection
 * neutralized by the platform writer). Owner: whole organization; branch manager: their branch (RLS + scopes); no S3
 * ever (no S3 table is read); S2F family items only for roles holding S2F (RLS on student_profile_items).
 */
export interface ListExporter {
  key: string;
  action: "export.students_list";
  branchFilter: true;
  build(trx: Transaction<DB>, ctx: TenantContext, options: ExportOptions): Promise<Sheet[]>;
  subjects: ReturnType<typeof childSubjects>;
}

/** Levels each list reads (FR-065a stamp): identity/administrative lists S0–S1; the profile list adds S2/S2F (M1). */
const S1_LIST = ["S0", "S1"] as const;
const S2_LIST = ["S0", "S1", "S2", "S2F"] as const;

const childCols = [
  { key: "label", header: "Nhãn" },
  { key: "code", header: "Mã học sinh" },
  { key: "name", header: "Họ tên trẻ" },
];
type Child = Awaited<ReturnType<typeof visibleChildren>>[number];
const childCells = (c: Child) => ({
  label: c.is_synthetic ? SYNTHETIC_LABEL : "",
  code: c.student_code,
  name: c.full_name,
});

async function withChildren(
  trx: Transaction<DB>,
  ctx: TenantContext,
  key: string,
  options: ExportOptions,
  fn: (children: Child[], byId: Map<string, Child>) => Promise<Sheet[]>,
): Promise<Sheet[]> {
  const children = await visibleChildren(trx, options.branchId);
  const sheets = await fn(children, new Map(children.map((c) => [c.id, c])));
  await auditChildrenIncluded(trx, ctx, key, children);
  return sheets;
}

const ids = (children: Child[]) =>
  children.length ? children.map((c) => c.id) : ["00000000-0000-0000-0000-000000000000"];

export const LIST_EXPORTERS: ListExporter[] = [
  {
    key: "students.list",
    action: "export.students_list",
    branchFilter: true,
    subjects: childSubjects(S1_LIST),
    build: (trx, ctx, options) =>
      withChildren(trx, ctx, "students.list", options, async (children) => {
        const details = await trx
          .selectFrom("student_details")
          .select(["student_id", "date_of_birth", "gender", "home_language", "group_label"])
          .where("student_id", "in", ids(children))
          .execute();
        const d = new Map(details.map((x) => [x.student_id, x]));
        return [
          {
            name: "Danh sách trẻ",
            columns: [
              ...childCols,
              { key: "preferred", header: "Tên thường gọi" },
              { key: "dob", header: "Ngày sinh" },
              { key: "gender", header: "Giới tính" },
              { key: "branchCode", header: "Mã chi nhánh" },
              { key: "branch", header: "Chi nhánh" },
              { key: "status", header: "Trạng thái theo học" },
              { key: "group", header: "Nhóm/lớp" },
              { key: "language", header: "Ngôn ngữ ở nhà" },
            ],
            rows: children.map((c) => ({
              ...childCells(c),
              preferred: c.preferred_name ?? "",
              dob: dateText(d.get(c.id)?.date_of_birth),
              gender: GENDER_LABEL[d.get(c.id)?.gender ?? ""] ?? "",
              branchCode: c.branch_code,
              branch: c.branch_name,
              status: STATUS_LABEL[c.enrollment_status] ?? c.enrollment_status,
              group: d.get(c.id)?.group_label ?? "",
              language: d.get(c.id)?.home_language ?? "",
            })),
          },
        ];
      }),
  },
  {
    key: "students.guardians",
    action: "export.students_list",
    branchFilter: true,
    subjects: childSubjects(S1_LIST),
    build: (trx, ctx, options) =>
      withChildren(trx, ctx, "students.guardians", options, async (children, byId) => {
        const rows = await trx
          .selectFrom("guardian_relationships as r")
          .innerJoin("guardians as g", "g.id", "r.guardian_id")
          .select([
            "r.student_id",
            "g.full_name",
            "g.phone_e164",
            "g.email",
            "r.relation_type",
            "r.has_consent_authority",
            "r.may_be_contacted",
            "r.is_primary_contact",
            "r.status",
            "r.verification_status",
          ])
          .where("r.student_id", "in", ids(children))
          .orderBy("r.student_id")
          .execute();
        return [
          {
            name: "Người giám hộ",
            columns: [
              ...childCols,
              { key: "guardian", header: "Người giám hộ" },
              { key: "phone", header: "Số điện thoại" },
              { key: "email", header: "Email" },
              { key: "relation", header: "Quan hệ" },
              { key: "authority", header: "Có thẩm quyền đồng ý" },
              { key: "contact", header: "Được liên hệ" },
              { key: "primary", header: "Liên hệ chính" },
              { key: "status", header: "Trạng thái quan hệ" },
              { key: "verified", header: "Xác minh" },
            ],
            rows: rows.map((r) => ({
              ...childCells(byId.get(r.student_id)!),
              guardian: r.full_name,
              phone: r.phone_e164,
              email: r.email ?? "",
              relation: RELATION_LABEL[r.relation_type] ?? r.relation_type,
              authority: yesNo(r.has_consent_authority),
              contact: yesNo(r.may_be_contacted),
              primary: yesNo(r.is_primary_contact),
              status: RELATION_STATUS_LABEL[r.status] ?? r.status,
              verified: r.verification_status === "verified" ? "Đã xác minh" : "Chưa xác minh",
            })),
          },
        ];
      }),
  },
  {
    key: "students.enrollments",
    action: "export.students_list",
    branchFilter: true,
    subjects: childSubjects(S1_LIST),
    build: (trx, ctx, options) =>
      withChildren(trx, ctx, "students.enrollments", options, async (children, byId) => {
        const rows = await trx
          .selectFrom("enrollments as e")
          .innerJoin("branches as b", "b.id", "e.branch_id")
          .select([
            "e.student_id",
            "b.code",
            "b.name",
            "e.status",
            "e.starts_on",
            "e.ends_on",
            "e.end_reason_code",
          ])
          .where("e.student_id", "in", ids(children))
          .orderBy("e.student_id")
          .orderBy("e.starts_on")
          .execute();
        return [
          {
            name: "Lịch sử theo học",
            columns: [
              ...childCols,
              { key: "branchCode", header: "Mã chi nhánh" },
              { key: "branch", header: "Chi nhánh" },
              { key: "status", header: "Trạng thái" },
              { key: "from", header: "Từ ngày" },
              { key: "to", header: "Đến ngày" },
              { key: "reason", header: "Mã lý do kết thúc" },
            ],
            rows: rows.map((r) => ({
              ...childCells(byId.get(r.student_id)!),
              branchCode: r.code,
              branch: r.name,
              status: STATUS_LABEL[r.status] ?? r.status,
              from: dateText(r.starts_on),
              to: dateText(r.ends_on),
              reason: r.end_reason_code ?? "",
            })),
          },
        ];
      }),
  },
  {
    key: "students.assignments",
    action: "export.students_list",
    branchFilter: true,
    subjects: childSubjects(S1_LIST),
    build: (trx, ctx, options) =>
      withChildren(trx, ctx, "students.assignments", options, async (children, byId) => {
        const rows = await trx
          .selectFrom("student_assignments as a")
          .innerJoin("memberships as m", "m.id", "a.membership_id")
          .innerJoin("users as u", "u.id", "m.user_id")
          .select(["a.student_id", "u.display_name", "a.care_role", "a.starts_on", "a.ends_on"])
          .where("a.student_id", "in", ids(children))
          .orderBy("a.student_id")
          .orderBy("a.starts_on")
          .execute();
        return [
          {
            name: "Phân công",
            columns: [
              ...childCols,
              { key: "staff", header: "Người phụ trách" },
              { key: "role", header: "Vai trò chăm sóc" },
              { key: "from", header: "Từ ngày" },
              { key: "to", header: "Đến ngày" },
            ],
            rows: rows.map((r) => ({
              ...childCells(byId.get(r.student_id)!),
              staff: r.display_name,
              role: CARE_ROLE_LABEL[r.care_role] ?? r.care_role,
              from: dateText(r.starts_on),
              to: dateText(r.ends_on),
            })),
          },
        ];
      }),
  },
  {
    key: "students.consents",
    action: "export.students_list",
    branchFilter: true,
    subjects: childSubjects(S1_LIST),
    build: (trx, ctx, options) =>
      withChildren(trx, ctx, "students.consents", options, async (children) => {
        const rows: Record<string, unknown>[] = [];
        for (const c of children) {
          const row: Record<string, unknown> = childCells(c);
          for (const p of PURPOSES) row[p] = CONSENT_LABEL[await consentStateOf(trx, c.id, p)] ?? "";
          rows.push(row);
        }
        return [
          {
            name: "Trạng thái đồng ý",
            columns: [...childCols, ...PURPOSES.map((p) => ({ key: p, header: PURPOSE_LABEL[p] }))],
            rows,
          },
        ];
      }),
  },
  {
    key: "students.profile",
    action: "export.students_list",
    branchFilter: true,
    subjects: childSubjects(S2_LIST),
    build: (trx, ctx, options) =>
      withChildren(trx, ctx, "students.profile", options, async (children, byId) => {
        const domains = await trx
          .selectFrom("development_profile_domains")
          .select([
            "student_id",
            "domain_code",
            "data_state",
            "current_description",
            "source_code",
            "recorded_on",
          ])
          .where("student_id", "in", ids(children))
          .orderBy("student_id")
          .orderBy("domain_code")
          .execute();
        const items = await trx
          .selectFrom("student_profile_items")
          .select(["student_id", "kind", "content", "domain_code", "source_code", "status", "recorded_on"])
          .where("student_id", "in", ids(children))
          .orderBy("student_id")
          .orderBy("recorded_on")
          .execute();
        return [
          {
            name: "Hồ sơ phát triển",
            columns: [
              ...childCols,
              { key: "domain", header: "Lĩnh vực" },
              { key: "state", header: "Tình trạng dữ liệu" },
              { key: "description", header: "Mô tả hiện tại" },
              { key: "source", header: "Nguồn" },
              { key: "date", header: "Ngày ghi nhận" },
            ],
            rows: domains.map((r) => ({
              ...childCells(byId.get(r.student_id)!),
              domain: DOMAIN_LABEL[r.domain_code] ?? r.domain_code,
              state: DATA_STATE_LABEL[r.data_state] ?? r.data_state,
              description: r.current_description ?? "",
              source: r.source_code ?? "",
              date: dateText(r.recorded_on),
            })),
          },
          {
            name: "Điểm mạnh, sở thích, nhu cầu",
            columns: [
              ...childCols,
              { key: "kind", header: "Loại mục" },
              { key: "content", header: "Nội dung" },
              { key: "domain", header: "Lĩnh vực" },
              { key: "source", header: "Nguồn" },
              { key: "status", header: "Trạng thái" },
              { key: "date", header: "Ngày ghi nhận" },
            ],
            rows: items.map((r) => ({
              ...childCells(byId.get(r.student_id)!),
              kind: r.kind,
              content: r.content,
              domain: r.domain_code ? (DOMAIN_LABEL[r.domain_code] ?? r.domain_code) : "",
              source: r.source_code,
              status: r.status,
              date: dateText(r.recorded_on),
            })),
          },
        ];
      }),
  },
];
