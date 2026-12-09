import type { Kysely } from "kysely";
import { uuidv7 } from "uuidv7";
import type { DB } from "../../src/db/types.ts";
import type { TenantContext } from "../../src/modules/authz/index.ts";
import type { ConsentSubjectDirectory } from "../../src/modules/consent/index.ts";

/**
 * Consent fixtures (T013). Inserted with the admin connection (bypasses RLS). Synthetic data only.
 */
export async function insertGuardianRelationship(
  admin: Kysely<DB>,
  orgId: string,
  studentId: string,
  recordedBy: string,
  opts: { authority?: boolean; verified?: boolean } = {},
): Promise<string> {
  const gid = uuidv7();
  await admin
    .insertInto("guardians")
    .values({
      id: gid,
      organization_id: orgId,
      full_name: "Người giám hộ (GIẢ LẬP)",
      name_search: "nguoi giam ho (gia lap)",
      phone_e164: `+849${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
      created_by: recordedBy,
    })
    .execute();
  const rid = uuidv7();
  const verified = opts.verified ?? true;
  await admin
    .insertInto("guardian_relationships")
    .values({
      id: rid,
      organization_id: orgId,
      student_id: studentId,
      guardian_id: gid,
      relation_type: "legal_guardian",
      has_consent_authority: opts.authority ?? true,
      starts_on: "2025-01-01",
      verification_status: verified ? "verified" : "unverified",
      verified_by: verified ? recordedBy : null,
      verified_at: verified ? new Date() : null,
      verification_method: verified ? "V1_IN_PERSON_ORIGINALS" : null,
      recorded_by: recordedBy,
    })
    .execute();
  return rid;
}

export async function insertFormVersion(
  admin: Kysely<DB>,
  orgId: string,
  createdBy: string,
): Promise<string> {
  const id = uuidv7();
  await admin
    .insertInto("consent_form_versions")
    .values({
      id,
      organization_id: orgId,
      version_label: `MAU-${id.slice(-8)}`,
      body_text: "MẪU — CHƯA DUYỆT PHÁP LÝ (GIẢ LẬP)",
      purpose_versions: JSON.stringify([{ code: "M1_EDUCATION_RECORD", version: 1 }]),
      effective_from: "2025-01-01",
      created_by: createdBy,
    })
    .execute();
  return id;
}

/** One immutable consent record with one item per purpose; `secondsAgo` orders records deterministically. */
export async function insertConsent(
  admin: Kysely<DB>,
  orgId: string,
  studentId: string,
  relationshipId: string,
  formVersionId: string,
  recordedBy: string,
  items: Record<string, "granted" | "refused" | "withdrawn">,
  secondsAgo = 0,
): Promise<string> {
  const id = uuidv7();
  const withdrawal = Object.values(items).includes("withdrawn");
  await admin
    .insertInto("consent_records")
    .values({
      id,
      organization_id: orgId,
      student_id: studentId,
      guardian_relationship_id: relationshipId,
      kind: withdrawal ? "withdrawal" : "decision",
      form_version_id: formVersionId,
      method: "paper_signed",
      signed_on: "2025-09-01",
      recorded_by: recordedBy,
      created_at: new Date(Date.now() - secondsAgo * 1000),
    })
    .execute();
  await admin
    .insertInto("consent_record_items")
    .values(
      Object.entries(items).map(([code, decision]) => ({
        record_id: id,
        organization_id: orgId,
        purpose_code: code,
        purpose_version: 1,
        decision,
      })),
    )
    .execute();
  return id;
}

/**
 * Test-only ConsentSubjectDirectory (lane B ships the real adapter in students/guardians/consent-directory.ts):
 * the child is "in scope" when the caller sees its row under RLS (S0 or P0).
 */
export const rlsConsentDirectory: ConsentSubjectDirectory = {
  async studentExistsInScope(db, _ctx: TenantContext, studentId) {
    const r = await db
      .selectFrom("students")
      .select(["current_branch_id", "is_synthetic"])
      .where("id", "=", studentId)
      .executeTakeFirst();
    return r ? { branchId: r.current_branch_id, isSynthetic: r.is_synthetic } : null;
  },
  async relationshipCanConsent() {
    return false;
  },
  async onPurposeWithdrawn() {
    return "applied" as const;
  },
  async verifyRelationship() {
    throw new Error("not available in the test directory");
  },
  async appendTimelineEvent() {},
};
