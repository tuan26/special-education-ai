import { beforeEach, describe, expect, it } from "vitest";
import { addGuardianRequest, lookupQuery } from "@/components/students/guardians/add-guardian";
import { historyLine } from "@/components/students/guardians/relationship-history";
import { createMockStudentData, resetMockStore } from "@/lib/students/mock-adapter";
import { mockStudentId } from "@/lib/students/mock-fixtures";
import { viGuardians } from "@/messages/vi-guardians";

// T197 (FR-010 → FR-013, FR-011a): the full Guardians tab. Search box meaning, the add request (existing XOR new
// person), history lines in words, and the synthetic adapter following the API rules. Synthetic data (GIẢ LẬP).
const owner = () => createMockStudentData({ role: "owner" });
const child1 = mockStudentId(1);

beforeEach(() => resetMockStore());

describe("lookupQuery", () => {
  it("reads a phone, an email or a name; too short → null", () => {
    expect(lookupQuery("0900 000 101")).toEqual({ phone: "0900 000 101" });
    expect(lookupQuery("me.bin@vi-du.invalid")).toEqual({ email: "me.bin@vi-du.invalid" });
    expect(lookupQuery("Trần Thị")).toEqual({ name: "Trần Thị" });
    expect(lookupQuery("09")).toBeNull();
    expect(lookupQuery("a")).toBeNull();
  });
});

describe("addGuardianRequest", () => {
  const form = {
    fullName: " Bà Mới (GIẢ LẬP) ",
    phone: " 0911222333 ",
    relationType: "grandparent" as const,
    hasConsentAuthority: true,
  };
  it("a picked guardian sends only its id and the relation fields", () => {
    const r = addGuardianRequest({ id: "g1", fullName: "X", phone: "+84900000101" }, form, false);
    expect(r).toEqual({
      guardianId: "g1",
      relationType: "grandparent",
      hasConsentAuthority: true,
      mayBeContacted: true,
      isPrimaryContact: false,
    });
  });
  it("a new person sends the trimmed name and phone", () => {
    const r = addGuardianRequest(null, form, true);
    expect(r.guardian).toEqual({ fullName: "Bà Mới (GIẢ LẬP)", phone: "0911222333" });
    expect(r.guardianId).toBeUndefined();
    expect(r.isPrimaryContact).toBe(true);
  });
});

describe("historyLine", () => {
  it("is plain Vietnamese without codes", () => {
    expect(historyLine({ change: "restricted", actorName: "Quản lý A" })).toBe("Hạn chế quan hệ · Quản lý A");
    expect(historyLine({ change: "account_link", actorName: null })).toBe(
      `${viGuardians.change.account_link} · ${viGuardians.someone}`,
    );
    for (const v of Object.values(viGuardians.change)) expect(v).not.toMatch(/[a-z]+_[a-z]+/);
  });
});

describe("synthetic adapter: guardian tab", () => {
  it("adds a new person as an unverified relationship and records it in the history", async () => {
    const d = owner();
    const rel = await d.addGuardian(child1, {
      guardian: { fullName: "Dì Mới (GIẢ LẬP)", phone: "0911 222 333" },
      relationType: "other_caregiver",
      hasConsentAuthority: false,
      mayBeContacted: true,
      isPrimaryContact: false,
    });
    expect(rel).toMatchObject({ status: "active", verificationStatus: "unverified", version: 1 });
    expect(rel.guardian.phone).toBe("+84911222333");
    expect((await d.listGuardians(child1)).map((r) => r.id)).toContain(rel.id);
    expect((await d.relationshipHistory(rel.id)).map((h) => h.change)).toEqual(["created"]);
  });

  it("an existing guardian can be linked once; a second active link is refused", async () => {
    const d = owner();
    const found = await d.lookupGuardians({ name: "tran thi hong" });
    expect(found.inScope).toHaveLength(1);
    const input = {
      guardianId: found.inScope[0]!.id,
      relationType: "mother" as const,
      hasConsentAuthority: true,
      mayBeContacted: true,
      isPrimaryContact: false,
    };
    await expect(d.addGuardian(child1, input)).rejects.toMatchObject({ status: 409 });
    await d.addGuardian(mockStudentId(2), input);
    expect((await d.listGuardians(mockStudentId(2)))[0]!.guardian.id).toBe(input.guardianId);
  });

  it("out of scope: only 'already in the organization', never the person; teachers cannot search", async () => {
    const r = await owner().lookupGuardians({ phone: "0900 000 999" });
    expect(r).toEqual({ inScope: [], existsOutOfScope: true });
    expect((await owner().lookupGuardians({ name: "không có ai" })).existsOutOfScope).toBe(false);
    await expect(
      createMockStudentData({ role: "teacher" }).lookupGuardians({ name: "Trần" }),
    ).rejects.toBeTruthy();
  });

  it("edit with version, verify, restrict, end — each step lands in the history, newest first", async () => {
    const d = owner();
    const rid = (await d.listGuardians(child1)).find(
      (r) => r.verificationStatus === "unverified" && r.status === "active",
    )!;
    await expect(d.updateRelationship(rid.id, { mayBeContacted: false, version: 99 })).rejects.toMatchObject({
      status: 409,
    });
    await d.updateRelationship(rid.id, { mayBeContacted: false, version: rid.version });
    await d.verifyRelationship(rid.id, {
      method: "V1_IN_PERSON_ORIGINALS",
      evidenceTypes: ["birth_certificate"],
    });
    const restricted = await d.restrictRelationship(rid.id, { reasonCode: "guardian_request" });
    expect(restricted).toMatchObject({ status: "restricted", affectedLinks: 1 });
    await d.endRelationship(rid.id, { endsOn: "2026-12-08", reasonCode: "guardian_request" });
    expect((await d.relationshipHistory(rid.id)).map((h) => h.change)).toEqual([
      "ended",
      "restricted",
      "verified",
      "updated",
      "created",
    ]);
  });

  it("changing the relation type of a verified relationship returns it to unverified", async () => {
    const d = owner();
    const v = (await d.listGuardians(child1)).find((r) => r.verificationStatus === "verified")!;
    const s = await d.updateRelationship(v.id, { relationType: "legal_guardian", version: v.version });
    expect(s.verificationStatus).toBe("unverified");
    expect((await d.relationshipHistory(v.id)).map((h) => h.change).slice(0, 2)).toEqual([
      "unverified",
      "updated",
    ]);
  });
});
