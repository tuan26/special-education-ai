import { GuardianLookupResponse, RelationshipHistoryResponse } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { us1World, type Us1World } from "../../support/us1.ts";
import { apiChildWithGuardian, verification } from "../../support/us3.ts";

// T197 (FR-010 → FR-013, FR-011a): the full Guardians tab reuses the existing endpoints; it adds a name search limited
// to the caller's scope and a read-only change history (type, actor, time). Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;

beforeAll(async () => {
  w = await us1World(admin, appDb, "TabGiamHo");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("guardian lookup by name (FR-011)", () => {
  it("finds in-scope guardians accent-insensitively; out of scope a name reveals nothing", async () => {
    const { sid } = await apiChildWithGuardian(w, "Tìm Theo Tên");
    const owner = await w.as("owner");
    const guardians = (await owner.get(`/api/v1/students/${sid}/guardians`)).json() as {
      guardian: { fullName: string; phone: string };
    }[];
    const g = guardians[0]!.guardian;
    const found = GuardianLookupResponse.parse(
      (await owner.post("/api/v1/guardians/lookup", { name: "me cua tim theo ten" })).json(),
    );
    expect(found.inScope.map((x) => x.fullName)).toContain(g.fullName);
    // Branch B manager cannot see the child: the name search is empty and does not say "exists".
    const mb = await w.as("managerB");
    const byName = await mb.post("/api/v1/guardians/lookup", { name: "Mẹ của Tìm Theo Tên" });
    expect(byName.statusCode, byName.body).toBe(200);
    expect(GuardianLookupResponse.parse(byName.json())).toEqual({ inScope: [], existsOutOfScope: false });
    // An exact phone still answers only "đã có trong tổ chức" (unchanged behaviour).
    const byPhone = GuardianLookupResponse.parse(
      (await mb.post("/api/v1/guardians/lookup", { phone: g.phone })).json(),
    );
    expect(byPhone).toEqual({ inScope: [], existsOutOfScope: true });
  });

  it("a name shorter than 2 characters or LIKE wildcards alone are refused or match nothing", async () => {
    const owner = await w.as("owner");
    expect((await owner.post("/api/v1/guardians/lookup", { name: "a" })).statusCode).toBe(400);
    expect((await owner.post("/api/v1/guardians/lookup", {})).statusCode).toBe(400);
    const wild = await owner.post("/api/v1/guardians/lookup", { name: "%%" });
    expect(wild.statusCode).toBe(400);
  });
});

describe("relationship change history (FR-011a)", () => {
  it("lists every change of the relationship, newest first, with type, actor and time only", async () => {
    const { sid, rid } = await apiChildWithGuardian(w, "Lịch Sử Quan Hệ");
    const m = await w.as("managerA");
    expect((await m.post(`/api/v1/guardian-relationships/${rid}/verify`, verification)).statusCode).toBe(200);
    const rel = (await m.get(`/api/v1/students/${sid}/guardians`)).json()[0] as { version: number };
    const upd = await m.patch(`/api/v1/guardian-relationships/${rid}`, {
      mayBeContacted: false,
      version: rel.version,
    });
    expect(upd.statusCode, upd.body).toBe(200);
    const restrict = await m.post(`/api/v1/guardian-relationships/${rid}/restrict`, {
      reasonCode: "guardian_request",
      note: "Ghi chú không được hiện (GIẢ LẬP)",
    });
    expect(restrict.statusCode, restrict.body).toBe(200);
    const end = await m.post(`/api/v1/guardian-relationships/${rid}/end`, {
      // Relative to today: the relationship starts on the day the test runs (a fixed date breaks on a later day).
      endsOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
      reasonCode: "guardian_request",
    });
    expect(end.statusCode, end.body).toBe(200);

    const res = await m.get(`/api/v1/guardian-relationships/${rid}/history`);
    expect(res.statusCode, res.body).toBe(200);
    const { items } = RelationshipHistoryResponse.parse(res.json());
    expect(items.map((i) => i.change)).toEqual(["ended", "restricted", "updated", "verified", "created"]);
    for (const i of items) {
      expect(Object.keys(i).sort()).toEqual(["actorName", "change", "id", "occurredAt"]);
      expect(i.actorName).toBeTruthy();
    }
    expect(res.body).not.toContain("GIẢ LẬP");
    expect(res.body).not.toContain("guardian_request");
  });

  it("only another relationship's events are excluded; owner and admin staff may read it", async () => {
    const one = await apiChildWithGuardian(w, "Hai Quan Hệ Một");
    const two = await apiChildWithGuardian(w, "Hai Quan Hệ Hai");
    const owner = await w.as("owner");
    await owner.post(`/api/v1/guardian-relationships/${two.rid}/verify`, verification);
    const a = RelationshipHistoryResponse.parse(
      (await owner.get(`/api/v1/guardian-relationships/${one.rid}/history`)).json(),
    );
    expect(a.items.map((i) => i.change)).toEqual(["created"]);
    const staff = await w.as("adminStaff");
    expect((await staff.get(`/api/v1/guardian-relationships/${two.rid}/history`)).statusCode).toBe(200);
  });

  it("people without guardian management or outside the branch cannot read it", async () => {
    const { rid } = await apiChildWithGuardian(w, "Lịch Sử Bị Chặn");
    const teacher = await w.as("teacherA");
    expect([403, 404]).toContain(
      (await teacher.get(`/api/v1/guardian-relationships/${rid}/history`)).statusCode,
    );
    const mb = await w.as("managerB");
    expect((await mb.get(`/api/v1/guardian-relationships/${rid}/history`)).statusCode).toBe(404);
    const parent = await w.as("parent");
    expect([403, 404]).toContain(
      (await parent.get(`/api/v1/guardian-relationships/${rid}/history`)).statusCode,
    );
  });
});
