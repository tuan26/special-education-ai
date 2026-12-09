import { randomBytes, randomInt } from "node:crypto";
import type { Transaction } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { TenantContext } from "../../authz/index.ts";
import type { ExportOptions, Sheet } from "../../platform/index.ts";
import {
  auditChildrenIncluded,
  childSubjects,
  CONSENT_LABEL,
  consentStateOf,
  DATA_STATE_LABEL,
  DOMAIN_LABEL,
  GENDER_LABEL,
  PURPOSE_LABEL,
  PURPOSES,
  STATUS_LABEL,
  visibleChildren,
} from "./shared.ts";

/**
 * Pseudonymized export `students.pseudonymized` (T154, FR-067, SC-010, D-25). Removed: full name, preferred name,
 * student code, date of birth (→ age in months), guardians, address, phone, photo, staff names, EVERY free-text field
 * and all S3 content. Each child gets a new random code for this export only (no mapping is stored) and rows are
 * shuffled (the order never reveals the internal order). Categorical columns with fewer than 5 children in a value are
 * merged into "khác". The file states that pseudonymized data is still personal data.
 */
export const PSEUDONYMIZED_NOTE = "Dữ liệu bí danh hóa — vẫn là dữ liệu cá nhân, không phải ẩn danh";
export const SMALL_GROUP = 5;
export const OTHER = "khác";

export interface PseudoInput {
  ageMonths: number;
  gender: string;
  branch: string;
  status: string;
  domains: Record<string, string>;
  consents: Record<string, string>;
  profileItemCount: number;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function randomCode(): string {
  const bytes = randomBytes(10);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

/** Pure step (unit-tested): codes, small-group suppression, shuffle. */
export function pseudonymize(children: PseudoInput[]): Sheet[] {
  const domainCodes = Object.keys(DOMAIN_LABEL);
  const categorical: Record<string, string>[] = children.map((c) => ({
    gender: c.gender,
    branch: c.branch,
    status: c.status,
    ...Object.fromEntries(domainCodes.map((d) => [`d_${d}`, c.domains[d] ?? DATA_STATE_LABEL.no_data!])),
    ...Object.fromEntries(PURPOSES.map((p) => [`c_${p}`, c.consents[p] ?? CONSENT_LABEL.none!])),
  }));
  const keys = categorical.length ? Object.keys(categorical[0]!) : [];
  for (const k of keys) {
    const counts = new Map<string, number>();
    for (const row of categorical) counts.set(row[k]!, (counts.get(row[k]!) ?? 0) + 1);
    for (const row of categorical) if ((counts.get(row[k]!) ?? 0) < SMALL_GROUP) row[k] = OTHER;
  }
  const used = new Set<string>();
  const rows = children.map((c, i) => {
    let code = randomCode();
    while (used.has(code)) code = randomCode();
    used.add(code);
    return { code, age: c.ageMonths, items: c.profileItemCount, ...categorical[i] };
  });
  for (let i = rows.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [rows[i], rows[j]] = [rows[j]!, rows[i]!];
  }
  return [
    { name: "Ghi chú", columns: [{ key: "note", header: PSEUDONYMIZED_NOTE }], rows: [] },
    {
      name: "Dữ liệu bí danh hóa",
      columns: [
        { key: "code", header: "Mã bí danh (chỉ dùng cho lần xuất này)" },
        { key: "age", header: "Tuổi (tháng)" },
        { key: "gender", header: "Giới tính" },
        { key: "branch", header: "Chi nhánh" },
        { key: "status", header: "Trạng thái theo học" },
        ...domainCodes.map((d) => ({ key: `d_${d}`, header: `Lĩnh vực: ${DOMAIN_LABEL[d]}` })),
        ...PURPOSES.map((p) => ({ key: `c_${p}`, header: `Đồng ý: ${PURPOSE_LABEL[p]}` })),
        { key: "items", header: "Số mục hồ sơ phát triển" },
      ],
      rows,
    },
  ];
}

export function ageInMonths(birthMonth: Date | string, now: Date): number {
  const b = typeof birthMonth === "string" ? new Date(`${birthMonth.slice(0, 10)}T00:00:00Z`) : birthMonth;
  return Math.max(0, (now.getUTCFullYear() - b.getFullYear()) * 12 + (now.getUTCMonth() - b.getMonth()));
}

export const PSEUDONYMIZED_EXPORTER = {
  key: "students.pseudonymized",
  action: "export.students_pseudonymized" as const,
  branchFilter: true,
  // FR-065a: children behind the pseudonymized rows and the levels used (domains/items are S2/S2F, M1).
  subjects: childSubjects(["S0", "S1", "S2", "S2F"]),
  async build(trx: Transaction<DB>, ctx: TenantContext, options: ExportOptions = {}): Promise<Sheet[]> {
    const children = await visibleChildren(trx, options.branchId);
    const ids = children.length ? children.map((c) => c.id) : ["00000000-0000-0000-0000-000000000000"];
    const genders = new Map(
      (
        await trx
          .selectFrom("student_details")
          .select(["student_id", "gender"])
          .where("student_id", "in", ids)
          .execute()
      ).map((d) => [d.student_id, d.gender]),
    );
    const domains = await trx
      .selectFrom("development_profile_domains")
      .select(["student_id", "domain_code", "data_state"])
      .where("student_id", "in", ids)
      .execute();
    const items = await trx
      .selectFrom("student_profile_items")
      .select(["student_id"])
      .where("student_id", "in", ids)
      .where("status", "=", "active")
      .execute();
    const now = new Date();
    const input: PseudoInput[] = [];
    for (const c of children) {
      const consents: Record<string, string> = {};
      for (const p of PURPOSES)
        consents[p] = CONSENT_LABEL[await consentStateOf(trx, c.id, p)] ?? CONSENT_LABEL.none!;
      input.push({
        ageMonths: ageInMonths(c.birth_month, now),
        gender: GENDER_LABEL[genders.get(c.id) ?? "unspecified"] ?? GENDER_LABEL.unspecified!,
        // Branch code + name in ONE categorical column, so small-group suppression covers both (FR-067, FR-078a).
        branch: `${c.branch_code} — ${c.branch_name}`,
        status: STATUS_LABEL[c.enrollment_status] ?? c.enrollment_status,
        domains: Object.fromEntries(
          domains
            .filter((d) => d.student_id === c.id)
            .map((d) => [d.domain_code, DATA_STATE_LABEL[d.data_state] ?? DATA_STATE_LABEL.no_data!]),
        ),
        consents,
        profileItemCount: items.filter((i) => i.student_id === c.id).length,
      });
    }
    const sheets = pseudonymize(input);
    await auditChildrenIncluded(trx, ctx, "students.pseudonymized", children);
    return sheets;
  },
};
