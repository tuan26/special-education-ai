import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signIn } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg, type OrgFixture } from "../../support/fixtures.ts";
import { Browser, createTestApp } from "../../support/http.ts";

// 002 T191 (FR-078a, founder D-38): branch code — auto CNnnn, unique per organization case-insensitively, format,
// edit with branch.update, 409 branch_code_taken, audit org.branch_code_changed (old → new), additive in responses.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
let other: OrgFixture;
let env: Awaited<ReturnType<typeof createTestApp>>;
let owner: Browser;
let manager: Browser;
let teacher: Browser;

type B = { id: string; code: string; name: string; version: number };
const list = async (b: Browser, q = "") => (await b.get(`/api/v1/branches${q}`)).json().items as B[];

beforeAll(async () => {
  org = await createOrg(admin, "BranchCode");
  other = await createOrg(admin, "BranchCodeOther");
  env = await createTestApp(appDb);
  owner = await signIn(admin, new Browser(env.app), env.clock, org.ownerUserId);
  manager = await signIn(admin, new Browser(env.app), env.clock, org.managerAUserId);
  teacher = await signIn(admin, new Browser(env.app), env.clock, org.teacherAUserId);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("branch code (FR-078a)", () => {
  it("existing fixture branches have codes; a new branch without code gets the next free CNnnn", async () => {
    const before = await list(owner);
    expect(before.every((b) => /^[A-Za-z0-9-]{2,20}$/.test(b.code))).toBe(true);
    const max = Math.max(
      ...before.filter((b) => /^CN\d+$/i.test(b.code)).map((b) => Number(b.code.slice(2))),
      0,
    );
    const res = await owner.post("/api/v1/branches", { name: "Cơ sở Mã Tự Sinh (giả lập)" });
    expect(res.statusCode).toBe(201);
    expect(res.json().code).toBe(`CN${String(max + 1).padStart(3, "0")}`);
    // A custom CN code with a higher number moves the sequence on; another organization has its own sequence.
    expect(
      (await owner.post("/api/v1/branches", { name: "Cơ sở Mã Riêng (giả lập)", code: "cn050" })).json().code,
    ).toBe("cn050");
    expect((await owner.post("/api/v1/branches", { name: "Cơ sở Sau Mã Riêng (giả lập)" })).json().code).toBe(
      "CN051",
    );
    const otherCodes = await admin
      .selectFrom("branches")
      .select("code")
      .where("organization_id", "=", other.orgId)
      .execute();
    expect(otherCodes.map((r) => r.code).sort()).toEqual(
      otherCodes.map((_, i) => `CN${String(i + 1).padStart(3, "0")}`),
    );
  });

  it("validates format and refuses a duplicate code case-insensitively with 409 branch_code_taken", async () => {
    for (const code of ["A", "CN 01", "Á01", "x".repeat(21), "CN_01"]) {
      const r = await owner.post("/api/v1/branches", { name: `Sai mã ${code} (giả lập)`, code });
      expect(r.statusCode, code).toBe(400);
      expect(r.json().errors[0].path, code).toBe("code");
    }
    const ok = await owner.post("/api/v1/branches", { name: "Cơ sở Q7 (giả lập)", code: "Q7-HCM" });
    expect(ok.statusCode).toBe(201);
    const dup = await owner.post("/api/v1/branches", { name: "Cơ sở Q7 khác (giả lập)", code: "q7-hcm" });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().code).toBe("branch_code_taken");
    // Same code in another organization is fine (unique per organization only).
    const otherOwner = await signIn(admin, new Browser(env.app), env.clock, other.ownerUserId);
    expect(
      (await otherOwner.post("/api/v1/branches", { name: "Q7 (giả lập)", code: "Q7-HCM" })).statusCode,
    ).toBe(201);
    // Database layer: the CHECK and the unique index hold even without the API.
    await expect(
      sql`update branches set code = 'bad code' where id = ${org.branchA}`.execute(admin),
    ).rejects.toThrow();
    await expect(
      sql`update branches set code = 'Q7-hcm' where id = ${org.branchA}`.execute(admin),
    ).rejects.toThrow(/branches_code_per_org/);
  });

  it("branch manager edits the code of their branch; audit org.branch_code_changed keeps old → new", async () => {
    const [mine] = await list(manager);
    const oldCode = mine!.code;
    const r = await manager.patch(`/api/v1/branches/${mine!.id}`, { code: "BM-A1", version: mine!.version });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ code: "BM-A1", version: mine!.version + 1 });
    const ev = await admin
      .selectFrom("audit_events")
      .select(["actor_user_id", "before", "after", "branch_id", "target_id"])
      .where("organization_id", "=", org.orgId)
      .where("action", "=", "org.branch_code_changed")
      .orderBy("seq", "desc")
      .executeTakeFirstOrThrow();
    expect(ev).toMatchObject({
      actor_user_id: org.managerAUserId,
      before: { branchCode: oldCode },
      after: { branchCode: "BM-A1" },
      branch_id: mine!.id,
      target_id: mine!.id,
    });
    // Duplicate on update → 409; another branch (out of scope) → 404; a teacher cannot edit.
    const all = await list(owner);
    const taken = all.find((b) => b.id !== mine!.id)!.code;
    const dup = await manager.patch(`/api/v1/branches/${mine!.id}`, {
      code: taken,
      version: mine!.version + 1,
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().code).toBe("branch_code_taken");
    expect(
      (await manager.patch(`/api/v1/branches/${org.branchB}`, { code: "ZZ-1", version: 1 })).statusCode,
    ).toBe(404);
    expect(
      (await teacher.patch(`/api/v1/branches/${mine!.id}`, { code: "ZZ-2", version: mine!.version + 1 }))
        .statusCode,
    ).toBe(404);
    // Changing the code leaves everything that references the branch intact (code is no key).
    const refs = await admin
      .selectFrom("role_assignments")
      .select("id")
      .where("branch_id", "=", mine!.id)
      .execute();
    expect(refs.length).toBeGreaterThan(0);
    // A save without code change writes no code event.
    const n = async () =>
      (
        await admin
          .selectFrom("audit_events")
          .select(sql<number>`count(*)::int`.as("n"))
          .where("organization_id", "=", org.orgId)
          .where("action", "=", "org.branch_code_changed")
          .executeTakeFirstOrThrow()
      ).n;
    const count = await n();
    expect(
      (
        await manager.patch(`/api/v1/branches/${mine!.id}`, {
          phone: "0900000001",
          version: mine!.version + 1,
        })
      ).statusCode,
    ).toBe(200);
    expect(await n()).toBe(count);
  });

  it("search by code or name; transfer target list returns code + name only", async () => {
    const byCode = await list(owner, "?q=q7-h");
    expect(byCode.map((b) => b.code)).toEqual(["Q7-HCM"]);
    const byName = await list(owner, `?q=${encodeURIComponent("Mã Tự Sinh")}`);
    expect(byName).toHaveLength(1);
    expect(await list(owner, "?q=%25")).toHaveLength(0); // LIKE wildcards are literal
    const targets = (await manager.get("/api/v1/branches?purpose=transfer_target")).json() as Record<
      string,
      unknown
    >[];
    expect(targets.length).toBeGreaterThan(1);
    for (const t of targets) expect(Object.keys(t).sort()).toEqual(["code", "id", "name"]);
  });
});
