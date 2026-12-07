import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TenantContext } from "../../../src/modules/authz/index.ts";
import { listInfoRecipients } from "../../../src/modules/students/index.ts";
import { fixedClock } from "../../../src/shared/clock.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg, type OrgFixture } from "../../support/fixtures.ts";
import { createStaff, insertStudent, type StaffFixture } from "../../support/students-fixtures.ts";

// T115 (US6, TC-28, FR-013a): the "information recipients" interface (used by 008/009) returns ONLY relationships that
// are verified, active, may be contacted and not ended; unverified, restricted, ended or "do not contact" never appear.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
const clock = fixedClock(new Date("2026-12-07T02:00:00Z"));
let org: OrgFixture;
let staff: StaffFixture;
let sid: string;
const ids: Record<string, string> = {};

const ctx = (userId: string, activeRole: TenantContext["activeRole"], branchId?: string): TenantContext => ({
  userId,
  organizationId: org.orgId,
  activeRole,
  scopes: branchId ? [{ kind: "branch", branchId }] : [{ kind: "org" }],
  requestId: "recipients",
  mfaVerified: true,
  lastAuthAt: new Date(),
});

async function rel(label: string, over: Record<string, unknown>) {
  const gid = uuidv7();
  await admin
    .insertInto("guardians")
    .values({
      id: gid,
      organization_id: org.orgId,
      full_name: `${label} (GIẢ LẬP)`,
      name_search: label.toLowerCase(),
      phone_e164: `+849${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
      created_by: org.ownerUserId,
    })
    .execute();
  const id = uuidv7();
  await admin
    .insertInto("guardian_relationships")
    .values({
      id,
      organization_id: org.orgId,
      student_id: sid,
      guardian_id: gid,
      relation_type: "other_caregiver",
      has_consent_authority: false,
      may_be_contacted: true,
      starts_on: "2025-01-01",
      verification_status: "verified",
      verified_by: org.ownerUserId,
      verified_at: new Date(),
      verification_method: "V1_IN_PERSON_ORIGINALS",
      recorded_by: org.ownerUserId,
      ...over,
    })
    .execute();
  ids[label] = id;
  return id;
}

beforeAll(async () => {
  org = await createOrg(admin, "NguoiNhan");
  staff = await createStaff(admin, org, "NguoiNhan");
  sid = await insertStudent(admin, org);
  const ok = await rel("Hop le", { is_primary_contact: true, relation_type: "mother" });
  await rel("Chua xac minh", {
    verification_status: "unverified",
    verified_by: null,
    verified_at: null,
    verification_method: null,
  });
  await rel("Han che", { status: "restricted", restriction_reason_code: "court_order" });
  await rel("Da ket thuc", { status: "ended", ends_on: "2026-01-01" });
  await rel("Khong lien he", { may_be_contacted: false });
  await admin
    .insertInto("guardian_account_links")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      relationship_id: ok,
      membership_id: staff.parentMembershipId,
      status: "verified",
      verified_by: org.ownerUserId,
      verified_at: new Date(),
      created_by: org.ownerUserId,
    })
    .execute();
});
afterAll(async () => Promise.all([admin.destroy(), appDb.destroy()]));

describe("listInfoRecipients (FR-013a)", () => {
  it("returns only the verified, active, contactable, not-ended relationship with its verified links", async () => {
    const list = await listInfoRecipients({ db: appDb, clock }, ctx(org.ownerUserId, "owner"), sid);
    expect(list).toEqual([
      {
        relationshipId: ids["Hop le"],
        guardianId: expect.any(String),
        displayName: "Hop le (GIẢ LẬP)",
        relationType: "mother",
        isPrimaryContact: true,
        linkedMembershipIds: [staff.parentMembershipId],
      },
    ]);
  });

  it("a relationship that becomes restricted leaves the list at once", async () => {
    await admin
      .updateTable("guardian_relationships")
      .set({ status: "restricted", restriction_reason_code: "court_order", is_primary_contact: false })
      .where("id", "=", ids["Hop le"]!)
      .execute();
    const list = await listInfoRecipients(
      { db: appDb, clock },
      ctx(org.managerAUserId, "branch_manager", org.branchA),
      sid,
    );
    expect(list).toEqual([]);
  });

  it("callers without S1 (teacher not assigned, other branch manager) get 404", async () => {
    await expect(
      listInfoRecipients({ db: appDb, clock }, ctx(org.teacherAUserId, "teacher", org.branchA), sid),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      listInfoRecipients({ db: appDb, clock }, ctx(staff.managerBUserId, "branch_manager", org.branchB), sid),
    ).rejects.toMatchObject({ status: 404 });
  });
});
