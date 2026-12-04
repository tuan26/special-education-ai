/**
 * Deterministic synthetic children for Feature 002 (T037, SC-013, R2-17, FR-070). NEVER real people: every name is
 * marked "(GIẢ LẬP)", phones are in the reserved +8490000xxxx range, e-mails end with @example.test, the organization
 * is is_synthetic (the database forces students.is_synthetic = true). Refuses to run when APP_ENV=production.
 *
 * `planStudentsSynthetic(seed)` is a pure function: the same seed always gives the same plan (identifiers included);
 * `seedStudentsSynthetic` writes it idempotently (deterministic ids + ON CONFLICT DO NOTHING), connected as the
 * table owner (app_migrator → app_owner) like the 001 seed.
 *
 * One organization "Trung tâm Sao Mai (giả lập)", 7 branches, 15–25 children per branch (≥ 140), aged 18 months – 12
 * years at REFERENCE_DATE, covering FR-070: siblings sharing a guardian, several guardians, a "restricted" guardian,
 * no consent / withdrawn consent, external assessments verified / unverified / conflicting, transferred between
 * branches, left and came back, no assigned staff; plus every enrollment status.
 */
import { createHash } from "node:crypto";
import type { Kysely, Transaction } from "kysely";
import { hashPassword } from "../../modules/identity/index.ts";
import type { DB } from "../types.ts";
import { DEMO_PASSWORD } from "./synthetic.ts";

export const STUDENTS_SEED_ORG = "Trung tâm Sao Mai (giả lập)";
export const STUDENTS_SEED_DEFAULT = 2026;
export const REFERENCE_DATE = "2026-09-01";
export const BRANCH_NAMES = [
  "Cơ sở Hoàn Kiếm",
  "Cơ sở Đống Đa",
  "Cơ sở Hải Châu",
  "Cơ sở Ninh Kiều",
  "Cơ sở Quận 3",
  "Cơ sở Gò Vấp",
  "Cơ sở Biên Hòa",
] as const;

const PURPOSES_GRANTED = ["M1_EDUCATION_RECORD", "M2_HEALTH_RECORD", "M3_CHILD_PHOTO"] as const;
const FAMILY = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Phan", "Vũ", "Võ", "Đặng", "Bùi", "Đỗ"];
const MIDDLE = ["Minh", "Gia", "Bảo", "Ngọc", "Thanh", "Khánh", "Anh", "Thiên", "Hải", "Tuệ"];
const GIVEN = [
  "An",
  "Bình",
  "Châu",
  "Dũng",
  "Hà",
  "Khôi",
  "Lam",
  "My",
  "Nam",
  "Phúc",
  "Quân",
  "Sơn",
  "Thảo",
  "Vy",
];

export type ConsentScenario = "granted" | "none" | "withdrawn_m1";
export type AssessmentScenario = "none" | "verified" | "unverified" | "conflicting";

export interface PlannedGuardian {
  id: string;
  relationshipId: string;
  fullName: string;
  phone: string;
  relationType: "mother" | "father" | "grandparent" | "legal_guardian";
  status: "active" | "restricted";
  hasConsentAuthority: boolean;
  isPrimary: boolean;
  /** Shared with the previous child (siblings) — the guardian row is reused, a new relationship is created. */
  sharedWith: string | null;
}

export interface PlannedChild {
  id: string;
  code: string;
  fullName: string;
  branchIndex: number;
  dateOfBirth: string;
  ageMonths: number;
  status: "intake" | "active" | "paused" | "withdrawn";
  guardians: PlannedGuardian[];
  consent: ConsentScenario;
  assessment: AssessmentScenario;
  /** Previous branch (transfer applied) or null. */
  transferredFrom: number | null;
  /** Left once (enrollment ended "withdrawn") and came back. */
  returned: boolean;
  assigned: boolean;
  /** Linked to the branch's demo parent account (verified link). */
  parentLinked: boolean;
}

export interface StudentsPlan {
  seed: number;
  branchCounts: number[];
  children: PlannedChild[];
}

/** mulberry32: small deterministic PRNG. */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic UUID (version 8, RFC 9562 "custom") from the seed and a key. */
export function seedUuid(seed: number, key: string): string {
  const h = createHash("sha256").update(`sea-seed:${seed}:${key}`).digest();
  h[6] = (h[6]! & 0x0f) | 0x80;
  h[8] = (h[8]! & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

const addMonths = (iso: string, months: number, day: number) => {
  const [y, m] = iso.split("-").map(Number) as [number, number];
  const total = y * 12 + (m - 1) + months;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};
const searchKey = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

export function planStudentsSynthetic(seed = STUDENTS_SEED_DEFAULT): StudentsPlan {
  const rand = prng(seed);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]!;
  const counts = BRANCH_NAMES.map(() => 15 + Math.floor(rand() * 11));
  // At least 140 in total, never above 25 per branch.
  while (counts.reduce((a, b) => a + b, 0) < 140) {
    const i = counts.indexOf(Math.min(...counts));
    counts[i]! += 1;
  }
  const children: PlannedChild[] = [];
  let n = 0;
  for (const [branchIndex, count] of counts.entries()) {
    for (let k = 0; k < count; k++, n++) {
      const id = seedUuid(seed, `student:${n}`);
      const ageMonths = 18 + Math.floor(rand() * (144 - 18)); // 18 months .. 11 years 11 months
      const day = 1 + Math.floor(rand() * 28);
      const dateOfBirth = addMonths(REFERENCE_DATE, -ageMonths, day);
      const family = pick(FAMILY);
      const fullName = `${family} ${pick(MIDDLE)} ${pick(GIVEN)} (GIẢ LẬP)`;
      const prev = k > 0 ? children[children.length - 1]! : null;
      const guardian = (
        role: PlannedGuardian["relationType"],
        g: number,
        extra: Partial<PlannedGuardian> = {},
      ) => ({
        id: seedUuid(seed, `guardian:${n}:${g}`),
        relationshipId: seedUuid(seed, `relationship:${n}:${g}`),
        fullName: `${role === "father" ? "Bố" : role === "mother" ? "Mẹ" : role === "grandparent" ? "Bà" : "Người giám hộ"} ${family} (GIẢ LẬP)`,
        phone: `+8490000${String(n * 4 + g).padStart(4, "0")}`,
        relationType: role,
        status: "active" as const,
        hasConsentAuthority: role !== "grandparent",
        isPrimary: g === 0,
        sharedWith: null,
        ...extra,
      });
      const guardians: PlannedGuardian[] = [];
      if (n % 10 === 9 && prev) {
        // Sibling of the previous child: same mother (guardian row reused).
        const m = prev.guardians[0]!;
        guardians.push({ ...m, relationshipId: seedUuid(seed, `relationship:${n}:0`), sharedWith: prev.id });
      } else guardians.push(guardian("mother", 0));
      if (n % 3 === 0) guardians.push(guardian("father", 1, { isPrimary: false }));
      if (n % 17 === 4)
        guardians.push(guardian("grandparent", 2, { status: "restricted", isPrimary: false }));
      const status: PlannedChild["status"] =
        n % 23 === 5 ? "withdrawn" : n % 19 === 7 ? "paused" : n % 16 === 3 ? "intake" : "active";
      children.push({
        id,
        code: `SM${String(n + 1).padStart(5, "0")}`,
        fullName,
        branchIndex,
        dateOfBirth,
        ageMonths,
        status,
        guardians,
        consent: n % 7 === 2 ? "none" : n % 11 === 6 ? "withdrawn_m1" : "granted",
        assessment:
          n % 13 === 8 ? "conflicting" : n % 5 === 1 ? "verified" : n % 6 === 4 ? "unverified" : "none",
        transferredFrom: n % 12 === 10 ? (branchIndex + 1) % BRANCH_NAMES.length : null,
        returned: n % 14 === 11,
        assigned: n % 9 !== 0,
        parentLinked: k === 1,
      });
    }
  }
  return { seed, branchCounts: counts, children };
}

export interface StudentsSeedResult {
  organizationId: string;
  students: number;
  accounts: { role: string; login: string; branch: string }[];
}

type Role = "owner" | "branch_manager" | "specialist" | "teacher" | "parent" | "admin_staff";

export async function seedStudentsSynthetic(
  owner: Kysely<DB>,
  opts: { appEnv: string; seed?: number },
): Promise<StudentsSeedResult> {
  if (opts.appEnv === "production") throw new Error("Refusing to seed synthetic children in production");
  const seed = opts.seed ?? STUDENTS_SEED_DEFAULT;
  const plan = planStudentsSynthetic(seed);
  const id = (key: string) => seedUuid(seed, key);
  const pw = await hashPassword(DEMO_PASSWORD);
  const accounts: StudentsSeedResult["accounts"] = [];

  return owner.transaction().execute(async (trx) => {
    const orgId = id("org");
    await trx
      .insertInto("organizations")
      .values({
        id: orgId,
        name: STUDENTS_SEED_ORG,
        display_name: STUDENTS_SEED_ORG,
        contact_email: "lienhe.saomai@example.test",
        contact_phone: null,
        address: "Địa chỉ giả lập",
        logo_file_id: null,
        is_synthetic: true,
        session_policy: "{}",
        settings: "{}",
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
    const branches = BRANCH_NAMES.map((_, i) => id(`branch:${i}`));
    for (const [i, name] of BRANCH_NAMES.entries())
      await trx
        .insertInto("branches")
        .values({
          id: branches[i]!,
          organization_id: orgId,
          name,
          address: `${name} — địa chỉ giả lập`,
          phone: null,
        })
        .onConflict((oc) => oc.doNothing())
        .execute();

    const person = async (
      key: string,
      name: string,
      email: string,
      roles: { role: Role; branchId?: string }[],
    ) => {
      const userId = id(`user:${key}`);
      await trx
        .insertInto("users")
        .values({
          id: userId,
          email,
          username: null,
          display_name: `${name} (giả lập)`,
          password_hash: pw,
          password_changed_at: new Date(),
          email_verified_at: new Date(),
        })
        .onConflict((oc) => oc.doNothing())
        .execute();
      const membershipId = id(`membership:${key}`);
      await trx
        .insertInto("memberships")
        .values({
          id: membershipId,
          organization_id: orgId,
          user_id: userId,
          status: "active",
          invited_by: null,
          activated_at: new Date(),
          deactivated_at: null,
          deactivated_by: null,
          deactivation_reason: null,
        })
        .onConflict((oc) => oc.doNothing())
        .execute();
      for (const [j, r] of roles.entries())
        await trx
          .insertInto("role_assignments")
          .values({
            id: id(`role:${key}:${j}`),
            organization_id: orgId,
            membership_id: membershipId,
            role: r.role,
            branch_id: r.branchId ?? null,
            granted_by: null,
            revoked_at: null,
            revoked_by: null,
          })
          .onConflict((oc) => oc.doNothing())
          .execute();
      return { userId, membershipId };
    };

    const ownerU = await person("owner", "Chủ trung tâm Sao Mai", "chu.saomai@example.test", [
      { role: "owner" },
    ]);
    accounts.push({ role: "owner", login: "chu.saomai@example.test", branch: "—" });
    const staff = [];
    for (const [i, b] of branches.entries()) {
      const tag = `cn${i + 1}`;
      const mk = async (role: Role, key: string, name: string) => {
        const email = `${key}.${tag}.saomai@example.test`;
        const p = await person(`${key}:${i}`, `${name} ${BRANCH_NAMES[i]}`, email, [{ role, branchId: b }]);
        if (key === "quanly" || key === "phuhuynh")
          accounts.push({ role, login: email, branch: BRANCH_NAMES[i]! });
        return p;
      };
      staff.push({
        manager: await mk("branch_manager", "quanly", "Quản lý"),
        specialist: await mk("specialist", "chuyengia", "Chuyên gia"),
        teacher: await mk("teacher", "giaovien", "Giáo viên"),
        adminStaff: await mk("admin_staff", "hanhchinh", "Hành chính"),
        parent: await mk("parent", "phuhuynh", "Phụ huynh"),
      });
    }

    await trx
      .insertInto("org_data_controls")
      .values({ organization_id: orgId, reason: "Tổ chức giả lập (GIẢ LẬP)" })
      .onConflict((oc) => oc.doNothing())
      .execute();
    for (const t of ["student_org_settings", "consent_org_settings"] as const)
      await trx
        .insertInto(t)
        .values({ organization_id: orgId, updated_by: ownerU.userId })
        .onConflict((oc) => oc.doNothing())
        .execute();
    await trx
      .updateTable("student_org_settings")
      .set({ code_prefix: "SM", next_code_seq: plan.children.length + 1 })
      .where("organization_id", "=", orgId)
      .execute();
    const formId = id("consent-form");
    await trx
      .insertInto("consent_form_versions")
      .values({
        id: formId,
        organization_id: orgId,
        version_label: "MAU-2026-01",
        body_text: "MẪU — CHƯA DUYỆT PHÁP LÝ (GIẢ LẬP)",
        purpose_versions: JSON.stringify(
          [
            "M1_EDUCATION_RECORD",
            "M2_HEALTH_RECORD",
            "M3_CHILD_PHOTO",
            "M4_GUARDIAN_ONLINE_SHARING",
            "M5_AI_PROCESSING",
          ].map((code) => ({ code, version: 1 })),
        ),
        effective_from: "2026-01-01",
        created_by: ownerU.userId,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();

    for (const c of plan.children)
      await writeChild(trx, { orgId, branches, staff, ownerUserId: ownerU.userId, formId, id }, c);
    return { organizationId: orgId, students: plan.children.length, accounts };
  });
}

interface ChildDeps {
  orgId: string;
  branches: string[];
  staff: {
    manager: { userId: string };
    specialist: { userId: string; membershipId: string };
    teacher: { userId: string; membershipId: string };
    parent: { membershipId: string };
  }[];
  ownerUserId: string;
  formId: string;
  id: (key: string) => string;
}

async function writeChild(trx: Transaction<DB>, d: ChildDeps, c: PlannedChild): Promise<void> {
  const { orgId, id } = d;
  const branchId = d.branches[c.branchIndex]!;
  const staff = d.staff[c.branchIndex]!;
  await trx
    .insertInto("students")
    .values({
      id: c.id,
      organization_id: orgId,
      student_code: c.code,
      full_name: c.fullName,
      preferred_name: null,
      name_search: searchKey(c.fullName),
      birth_month: `${c.dateOfBirth.slice(0, 7)}-01`,
      current_branch_id: branchId,
      enrollment_status: c.status,
      is_synthetic: true,
      created_by: d.ownerUserId,
    })
    .onConflict((oc) => oc.doNothing())
    .execute();
  await trx
    .insertInto("student_details")
    .values({
      student_id: c.id,
      organization_id: orgId,
      date_of_birth: c.dateOfBirth,
      dob_precision: "day",
      gender: "unspecified",
      home_language: "Tiếng Việt",
      group_label: null,
      admin_note: null,
      updated_by: d.ownerUserId,
    })
    .onConflict((oc) => oc.doNothing())
    .execute();

  // Enrollment history: transfer (other branch, ended "transfer") and/or left-and-returned (ended "withdrawn").
  const past: {
    key: string;
    branch: string;
    starts: string;
    ends: string;
    reason: "transfer" | "withdrawn";
  }[] = [];
  if (c.returned)
    past.push({
      key: "left",
      branch: branchId,
      starts: "2024-09-01",
      ends: "2025-01-31",
      reason: "withdrawn",
    });
  if (c.transferredFrom !== null)
    past.push({
      key: "moved",
      branch: d.branches[c.transferredFrom]!,
      starts: "2025-03-01",
      ends: "2025-08-31",
      reason: "transfer",
    });
  for (const p of past)
    await trx
      .insertInto("enrollments")
      .values({
        id: id(`enrollment:${c.id}:${p.key}`),
        organization_id: orgId,
        student_id: c.id,
        branch_id: p.branch,
        status: "active",
        starts_on: p.starts,
        ends_on: p.ends,
        end_reason_code: p.reason,
        created_by: d.ownerUserId,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  await trx
    .insertInto("enrollments")
    .values({
      id: id(`enrollment:${c.id}:current`),
      organization_id: orgId,
      student_id: c.id,
      branch_id: branchId,
      status: c.status,
      starts_on: "2025-09-01",
      created_by: d.ownerUserId,
    })
    .onConflict((oc) => oc.doNothing())
    .execute();
  if (c.transferredFrom !== null)
    await trx
      .insertInto("branch_transfers")
      .values({
        id: id(`transfer:${c.id}`),
        organization_id: orgId,
        student_id: c.id,
        from_branch_id: d.branches[c.transferredFrom]!,
        to_branch_id: branchId,
        effective_on: "2025-09-01",
        reason_code: "family_moved",
        status: "applied",
        requested_by: d.staff[c.transferredFrom]!.manager.userId,
        decided_by: staff.manager.userId,
        decided_at: new Date("2025-08-20T02:00:00Z"),
      })
      .onConflict((oc) => oc.doNothing())
      .execute();

  for (const g of c.guardians) {
    if (!g.sharedWith)
      await trx
        .insertInto("guardians")
        .values({
          id: g.id,
          organization_id: orgId,
          full_name: g.fullName,
          name_search: searchKey(g.fullName),
          phone_e164: g.phone,
          email: null,
          address: null,
          contact_note: null,
          created_by: d.ownerUserId,
        })
        .onConflict((oc) => oc.doNothing())
        .execute();
    await trx
      .insertInto("guardian_relationships")
      .values({
        id: g.relationshipId,
        organization_id: orgId,
        student_id: c.id,
        guardian_id: g.id,
        relation_type: g.relationType,
        has_consent_authority: g.hasConsentAuthority,
        is_primary_contact: g.isPrimary,
        status: g.status,
        restriction_reason_code: g.status === "restricted" ? "court_order" : null,
        starts_on: "2025-09-01",
        verification_status: "verified",
        verified_by: d.ownerUserId,
        verified_at: new Date("2025-09-01T02:00:00Z"),
        verification_method: "V1_IN_PERSON_ORIGINALS",
        recorded_by: d.ownerUserId,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  }
  const primary = c.guardians[0]!;
  if (c.parentLinked)
    await trx
      .insertInto("guardian_account_links")
      .values({
        id: id(`link:${c.id}`),
        organization_id: orgId,
        relationship_id: primary.relationshipId,
        membership_id: staff.parent.membershipId,
        status: "verified",
        created_by: d.ownerUserId,
        verified_by: d.ownerUserId,
        verified_at: new Date("2025-09-02T02:00:00Z"),
        verification_method: "V1_IN_PERSON_ORIGINALS",
      })
      .onConflict((oc) => oc.doNothing())
      .execute();

  // Consent (immutable records): granted M1–M3; "withdrawn_m1" adds a later withdrawal of M1; "none" records nothing.
  const consent = async (
    key: string,
    kind: "decision" | "withdrawal",
    items: Record<string, string>,
    at: string,
  ) => {
    const recordId = id(`consent:${c.id}:${key}`);
    const inserted = await trx
      .insertInto("consent_records")
      .values({
        id: recordId,
        organization_id: orgId,
        student_id: c.id,
        guardian_relationship_id: primary.relationshipId,
        kind,
        form_version_id: d.formId,
        method: "paper_signed",
        signed_on: at.slice(0, 10),
        recorded_by: d.ownerUserId,
        created_at: new Date(at),
      })
      .onConflict((oc) => oc.doNothing())
      .returning("id")
      .executeTakeFirst();
    if (inserted)
      await trx
        .insertInto("consent_record_items")
        .values(
          Object.entries(items).map(([purpose_code, decision]) => ({
            record_id: recordId,
            organization_id: orgId,
            purpose_code,
            purpose_version: 1,
            decision,
          })),
        )
        .execute();
  };
  if (c.consent !== "none")
    await consent(
      "grant",
      "decision",
      Object.fromEntries(PURPOSES_GRANTED.map((p) => [p, "granted"])),
      "2025-09-02T02:00:00Z",
    );
  if (c.consent === "withdrawn_m1")
    await consent("withdraw", "withdrawal", { M1_EDUCATION_RECORD: "withdrawn" }, "2026-03-02T02:00:00Z");

  if (c.assigned) {
    for (const [role, m] of [
      ["lead_teacher", staff.teacher],
      ["lead_specialist", staff.specialist],
    ] as const)
      await trx
        .insertInto("student_assignments")
        .values({
          id: id(`assignment:${c.id}:${role}`),
          organization_id: orgId,
          student_id: c.id,
          membership_id: m.membershipId,
          care_role: role,
          starts_on: "2025-09-01",
          assigned_by: d.ownerUserId,
        })
        .onConflict((oc) => oc.doNothing())
        .execute();
  }

  // External assessments: start unverified (trigger), verified by a second person (owner ≠ specialist creator).
  const assessments: { key: string; verify: boolean; classification: string; facility: string }[] =
    c.assessment === "verified"
      ? [{ key: "a", verify: true, classification: "F84.0", facility: "Bệnh viện Nhi Mẫu (GIẢ LẬP)" }]
      : c.assessment === "unverified"
        ? [{ key: "a", verify: false, classification: "F80.1", facility: "Phòng khám Mẫu (GIẢ LẬP)" }]
        : c.assessment === "conflicting"
          ? [
              { key: "a", verify: true, classification: "F84.0", facility: "Bệnh viện Nhi Mẫu (GIẢ LẬP)" },
              {
                key: "b",
                verify: false,
                classification: "F90.0",
                facility: "Trung tâm Đánh giá Mẫu (GIẢ LẬP)",
              },
            ]
          : [];
  for (const a of assessments) {
    const assessmentId = id(`assessment:${c.id}:${a.key}`);
    await trx
      .insertInto("external_assessments")
      .values({
        id: assessmentId,
        organization_id: orgId,
        student_id: c.id,
        record_type: "developmental_assessment",
        facility_name: a.facility,
        facility_type: a.key === "a" ? "hospital" : "assessment_center",
        examined_on: a.key === "a" ? "2025-06-10" : "2025-11-20",
        provided_by: "guardian",
        created_by: staff.specialist.userId,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
    await trx
      .insertInto("external_assessment_contents")
      .values({
        assessment_id: assessmentId,
        organization_id: orgId,
        student_id: c.id,
        verbatim_result: `Kết quả nguyên văn mẫu, mã ${a.classification} (GIẢ LẬP)`,
        recommendations_original: "Khuyến nghị nguyên văn mẫu (GIẢ LẬP)",
        classification_code: a.classification,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
    if (a.verify)
      await trx
        .updateTable("external_assessments")
        .set({
          verification_status: "verified",
          verified_by: d.ownerUserId,
          verified_at: new Date("2025-07-01T02:00:00Z"),
          verification_document_type: "original",
        })
        .where("id", "=", assessmentId)
        .where("verification_status", "=", "unverified")
        .execute();
  }
}
