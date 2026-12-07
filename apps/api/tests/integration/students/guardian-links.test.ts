import { GuardianLink, MyChildrenResponse, RelationshipStateResponse } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signIn, switchTo } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { addMember, createUser } from "../../support/fixtures.ts";
import { Browser } from "../../support/http.ts";
import { apiChildWithGuardian, verification } from "../../support/us3.ts";
import { auditRows, newChild, us1World, type Us1World } from "../../support/us1.ts";

// T113 (US6, TC-03, TC-23, FR-026 → FR-028, FR-030): parent account link lifecycle pending → verified | rejected,
// → revoked; no self-verification; "Hạn chế" revokes at once; a changed relation type sends the relationship back to
// "Chưa xác minh" and the link back to "Chờ xác minh"; a withdrawn child revokes; matching e-mail/phone/name never
// creates a link. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;

beforeAll(async () => {
  w = await us1World(admin, appDb, "LienKetPH");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const link = async (rid: string, role: "managerA" | "adminStaff" | "owner" = "managerA") => {
  const res = await (
    await w.as(role)
  ).post(`/api/v1/guardian-relationships/${rid}/account-links`, {
    membershipId: w.staff.parentMembershipId,
  });
  expect(res.statusCode, res.body).toBe(201);
  return GuardianLink.parse(res.json());
};
const myChildren = async () => {
  const res = await (await w.as("parent")).get("/api/v1/me/children");
  expect(res.statusCode, res.body).toBe(200);
  return MyChildrenResponse.parse(res.json());
};
const linkRow = (id: string) =>
  admin
    .selectFrom("guardian_account_links")
    .select(["status", "revoke_reason_code", "verified_by"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
const notificationsOfParent = async () =>
  (
    await admin
      .selectFrom("in_app_notifications")
      .select("kind")
      .where("user_id", "=", w.staff.parentUserId)
      .execute()
  ).length;

describe("parent account links (US6)", () => {
  it("pending shows nothing; verified shows the minimal page of that child only; revoked hides it again", async () => {
    const x = await apiChildWithGuardian(w, "Con X");
    const y = await apiChildWithGuardian(w, "Con Y");
    const before = await notificationsOfParent();
    const l = await link(x.rid, "adminStaff"); // admin staff may only create "Chờ xác minh"
    expect(l.status).toBe("pending");
    let page = await myChildren();
    expect(page.items).toEqual([]);
    expect(page.pendingLinks).toBe(1);

    // Admin staff cannot decide (permissions §2) → 404.
    const hc = await (
      await w.as("adminStaff")
    ).post(`/api/v1/guardian-account-links/${l.id}/verify`, verification);
    expect(hc.statusCode).toBe(404);

    const m = await w.as("managerA");
    const v = await m.post(`/api/v1/guardian-account-links/${l.id}/verify`, {
      evidenceTypes: ["birth_certificate", "guardian_id_document"],
      note: "Đối chiếu bản gốc (GIẢ LẬP)",
    });
    expect(v.statusCode, v.body).toBe(200);
    expect(GuardianLink.parse(v.json()).status).toBe("verified");
    // FR-027a: the unverified relationship was verified in the same operation.
    const rel = await admin
      .selectFrom("guardian_relationships")
      .select(["verification_status", "verified_by"])
      .where("id", "=", x.rid)
      .executeTakeFirstOrThrow();
    expect(rel).toEqual({ verification_status: "verified", verified_by: w.org.managerAUserId });

    page = await myChildren();
    expect(page.pendingLinks).toBe(0);
    expect(page.items.map((c) => c.studentId)).toEqual([x.sid]);
    expect(page.items.map((c) => c.studentId)).not.toContain(y.sid);
    const child = page.items[0]!;
    expect(child.level).toBe("P0");
    expect(child.isSynthetic).toBe(true);
    expect(child.branchName).toContain("chi nhánh A");
    expect(Object.keys(child).sort()).toEqual(
      [
        "assignees",
        "branchName",
        "consentStates",
        "displayName",
        "isSynthetic",
        "level",
        "status",
        "studentId",
      ].sort(),
    );
    // The parent still has no other level: the full record is a 404.
    expect((await (await w.as("parent")).get(`/api/v1/students/${x.sid}`)).statusCode).toBe(404);
    expect((await (await w.as("parent")).get(`/api/v1/students/${x.sid}/guardians`)).statusCode).toBe(404);

    const r = await m.post(`/api/v1/guardian-account-links/${l.id}/revoke`, {
      reasonCode: "guardian_request",
    });
    expect(r.statusCode, r.body).toBe(200);
    expect(await linkRow(l.id)).toMatchObject({ status: "revoked", revoke_reason_code: "guardian_request" });
    expect((await myChildren()).items).toEqual([]); // effective at the next request

    // FR-030 / FR-074: every step audited (actor, target child, reason) and notified in the app.
    for (const action of ["guardian.link.created", "guardian.link.verified", "guardian.link.revoked"]) {
      const rows = await auditRows(admin, w.org.orgId, action, x.sid);
      expect(rows.length, action).toBeGreaterThanOrEqual(1);
      expect(rows[0]!.branch_id).toBe(w.org.branchA);
      expect(JSON.stringify(rows)).not.toContain("GIẢ LẬP");
    }
    expect((await auditRows(admin, w.org.orgId, "guardian.link.revoked", x.sid))[0]!.reason).toBe(
      "guardian_request",
    );
    expect(await notificationsOfParent()).toBe(before + 3);
  });

  it("reject: pending → rejected; a rejected link cannot be verified", async () => {
    const x = await apiChildWithGuardian(w, "Con tu choi");
    const l = await link(x.rid);
    const m = await w.as("managerA");
    const rj = await m.post(`/api/v1/guardian-account-links/${l.id}/reject`, {
      reasonCode: "identity_not_confirmed",
    });
    expect(rj.statusCode, rj.body).toBe(200);
    expect((await linkRow(l.id)).status).toBe("rejected");
    const v = await m.post(`/api/v1/guardian-account-links/${l.id}/verify`, verification);
    expect(v.statusCode).toBe(409);
    expect((await auditRows(admin, w.org.orgId, "guardian.link.rejected", x.sid))[0]!.reason).toBe(
      "identity_not_confirmed",
    );
  });

  it("the account holder cannot verify their own link (403 self_verification, audited)", async () => {
    const x = await apiChildWithGuardian(w, "Con tu xac minh");
    const both = await createUser(admin, "LienKetPH-ql-ph");
    const membership = await addMember(admin, w.org.orgId, both, [
      { role: "branch_manager", branchId: w.org.branchA },
      { role: "parent", branchId: w.org.branchA },
    ]);
    const res = await (
      await w.as("managerA")
    ).post(`/api/v1/guardian-relationships/${x.rid}/account-links`, {
      membershipId: membership,
    });
    expect(res.statusCode, res.body).toBe(201);
    const lid = res.json().id as string;
    const b = await signIn(admin, new Browser(w.env.app), w.env.clock, both);
    expect((await switchTo(b, w.org.orgId, "branch_manager")).statusCode).toBeLessThan(300);
    const v = await b.post(`/api/v1/guardian-account-links/${lid}/verify`, verification);
    expect(v.statusCode, v.body).toBe(403);
    expect(v.json().code).toBe("self_verification");
    expect((await linkRow(lid)).status).toBe("pending");
    const denied = (await auditRows(admin, w.org.orgId, "guardian.link.verified", x.sid)).filter(
      (e) => e.outcome === "denied",
    );
    expect(denied).toHaveLength(1);
  });

  it("V2 is locked (422 method_locked) and nothing changes", async () => {
    const x = await apiChildWithGuardian(w, "Con V2");
    const l = await link(x.rid);
    const v = await (
      await w.as("managerA")
    ).post(`/api/v1/guardian-account-links/${l.id}/verify`, {
      ...verification,
      method: "V2_PRIOR_ENROLLMENT_RECORDS",
    });
    expect(v.statusCode).toBe(422);
    expect(v.json().code).toBe("method_locked");
    expect((await linkRow(l.id)).status).toBe("pending");
  });

  it('"Hạn chế" revokes the link at once and staff see the "do not share" warning', async () => {
    const x = await apiChildWithGuardian(w, "Con han che");
    const l = await link(x.rid);
    const m = await w.as("managerA");
    expect((await m.post(`/api/v1/guardian-account-links/${l.id}/verify`, verification)).statusCode).toBe(
      200,
    );
    expect((await myChildren()).items.map((c) => c.studentId)).toContain(x.sid);
    const r = await m.post(`/api/v1/guardian-relationships/${x.rid}/restrict`, {
      reasonCode: "court_order",
      note: "Tình huống giả lập (GIẢ LẬP)",
    });
    expect(r.statusCode, r.body).toBe(200);
    expect(RelationshipStateResponse.parse(r.json())).toMatchObject({
      status: "restricted",
      affectedLinks: 1,
    });
    expect(await linkRow(l.id)).toMatchObject({
      status: "revoked",
      revoke_reason_code: "relationship_restricted",
    });
    expect((await myChildren()).items.map((c) => c.studentId)).not.toContain(x.sid);
    const detail = await m.get(`/api/v1/students/${x.sid}`);
    expect(detail.json().warnings.map((x2: { code: string }) => x2.code)).toContain("restricted_guardian");
    expect((await auditRows(admin, w.org.orgId, "guardian.relationship.restricted", x.sid))[0]!.reason).toBe(
      "court_order",
    );
    expect((await auditRows(admin, w.org.orgId, "guardian.link.revoked", x.sid)).length).toBe(1);
    // A restricted relationship cannot get a new link.
    const again = await m.post(`/api/v1/guardian-relationships/${x.rid}/account-links`, {
      membershipId: w.staff.parentMembershipId,
    });
    expect(again.statusCode).toBe(409);
  });

  it("changing the relation type of a verified relationship → unverified + link back to pending (FR-028)", async () => {
    const x = await apiChildWithGuardian(w, "Con doi quan he");
    const l = await link(x.rid);
    const m = await w.as("managerA");
    expect((await m.post(`/api/v1/guardian-account-links/${l.id}/verify`, verification)).statusCode).toBe(
      200,
    );
    const version = (
      await admin
        .selectFrom("guardian_relationships")
        .select("version")
        .where("id", "=", x.rid)
        .executeTakeFirstOrThrow()
    ).version;
    const p = await m.patch(`/api/v1/guardian-relationships/${x.rid}`, {
      relationType: "grandparent",
      version,
    });
    expect(p.statusCode, p.body).toBe(200);
    expect(RelationshipStateResponse.parse(p.json())).toMatchObject({
      verificationStatus: "unverified",
      affectedLinks: 1,
    });
    expect(await linkRow(l.id)).toMatchObject({ status: "pending", verified_by: null });
    expect((await myChildren()).items.map((c) => c.studentId)).not.toContain(x.sid);
    expect((await auditRows(admin, w.org.orgId, "guardian.relationship.unverified", x.sid)).length).toBe(1);
    // A stale version is refused.
    const stale = await m.patch(`/api/v1/guardian-relationships/${x.rid}`, {
      mayBeContacted: false,
      version,
    });
    expect(stale.statusCode).toBe(409);
  });

  it("ending the relationship and withdrawing the child revoke the link", async () => {
    const x = await apiChildWithGuardian(w, "Con ket thuc");
    const l = await link(x.rid);
    const m = await w.as("managerA");
    const e = await m.post(`/api/v1/guardian-relationships/${x.rid}/end`, {
      endsOn: "2027-06-30",
      reasonCode: "guardianship_changed",
    });
    expect(e.statusCode, e.body).toBe(200);
    expect(await linkRow(l.id)).toMatchObject({
      status: "revoked",
      revoke_reason_code: "relationship_ended",
    });

    const y = await apiChildWithGuardian(w, "Con nghi hoc");
    const ly = await link(y.rid);
    expect((await m.post(`/api/v1/guardian-account-links/${ly.id}/verify`, verification)).statusCode).toBe(
      200,
    );
    await admin
      .updateTable("students")
      .set({ enrollment_status: "withdrawn" })
      .where("id", "=", y.sid)
      .execute();
    expect(await linkRow(ly.id)).toMatchObject({
      status: "revoked",
      revoke_reason_code: "student_withdrawn",
    });
    expect((await myChildren()).items.map((c) => c.studentId)).not.toContain(y.sid);
  });

  it("matching e-mail/phone/name creates no link and gives no access (FR-027, TC-23)", async () => {
    const parent = await admin
      .selectFrom("users")
      .select(["email", "display_name"])
      .where("id", "=", w.staff.parentUserId)
      .executeTakeFirstOrThrow();
    const m = await w.as("managerA");
    const res = await m.post(
      "/api/v1/students",
      newChild(w.org.branchA, {
        fullName: "Con trùng email (GIẢ LẬP)",
        dateOfBirth: "2019-02-02",
        duplicateAcknowledged: true,
      }),
    );
    expect(res.statusCode, res.body).toBe(201);
    const sid = res.json().id as string;
    const g = await m.post(`/api/v1/students/${sid}/guardians`, {
      guardian: { fullName: parent.display_name, phone: "0907770001", email: parent.email },
      relationType: "mother",
      hasConsentAuthority: true,
      mayBeContacted: true,
      isPrimaryContact: true,
    });
    expect(g.statusCode, g.body).toBe(201);
    const links = await admin
      .selectFrom("guardian_account_links")
      .select("id")
      .where("relationship_id", "=", g.json().id as string)
      .execute();
    expect(links).toEqual([]);
    expect((await myChildren()).items.map((c) => c.studentId)).not.toContain(sid);
  });

  it("only a member holding the parent role can be linked; a second open link is refused", async () => {
    const x = await apiChildWithGuardian(w, "Con vai tro");
    const m = await w.as("managerA");
    const teacherMembership = w.staff.teacherAMembershipId;
    const bad = await m.post(`/api/v1/guardian-relationships/${x.rid}/account-links`, {
      membershipId: teacherMembership,
    });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().code).toBe("role_required");
    await link(x.rid);
    const dup = await m.post(`/api/v1/guardian-relationships/${x.rid}/account-links`, {
      membershipId: w.staff.parentMembershipId,
    });
    expect(dup.statusCode).toBe(409);
    const cands = await m.get(`/api/v1/guardian-relationships/${x.rid}/linkable-parents`);
    expect(cands.statusCode).toBe(200);
    expect(cands.json().items.map((c: { membershipId: string }) => c.membershipId)).toContain(
      w.staff.parentMembershipId,
    );
    // Branch B manager: the relationship is out of scope → 404.
    const mb = await w.as("managerB");
    expect((await mb.get(`/api/v1/guardian-relationships/${x.rid}/linkable-parents`)).statusCode).toBe(404);
  });
});
