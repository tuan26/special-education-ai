import { sql } from "kysely";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signIn } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg, createUser, addMember, type OrgFixture } from "../../support/fixtures.ts";
import { Browser, createTestApp } from "../../support/http.ts";

// TC-24, TC-31, TC-52 (FR-028, FR-031, FR-039): who may export what; step-up; formula injection; file only for
// the requester; link valid 5 minutes; file expires after 24 hours.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
let env: Awaited<ReturnType<typeof createTestApp>>;
let owner: Browser;
let manager: Browser;

beforeAll(async () => {
  org = await createOrg(admin, "Export");
  const evil = await createUser(admin, "Evil");
  await admin
    .updateTable("users")
    .set({ display_name: '=HYPERLINK("http://x","bấm")' })
    .where("id", "=", evil)
    .execute();
  await addMember(admin, org.orgId, evil, [{ role: "teacher", branchId: org.branchA }]);
  env = await createTestApp(appDb);
  owner = await signIn(admin, new Browser(env.app), env.clock, org.ownerUserId);
  manager = await signIn(admin, new Browser(env.app), env.clock, org.managerAUserId);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

async function exportAndFetch(b: Browser, exportKey: string, format: string) {
  const res = await b.post("/api/v1/exports", { exportKey, format });
  expect(res.statusCode, res.body).toBe(201);
  await env.drain();
  const id = res.json().id;
  expect((await b.get(`/api/v1/exports/${id}`)).json().status).toBe("ready");
  const link = await b.get(`/api/v1/exports/${id}/download`);
  expect(link.statusCode).toBe(302);
  return { id, location: link.headers.location as string };
}

describe("data export", () => {
  it("owner exports org admin data as CSV with BOM and neutralized formulas; no secrets", async () => {
    const { location } = await exportAndFetch(owner, "org_admin", "csv");
    const file = await owner.get(location);
    expect(file.statusCode).toBe(200);
    expect(file.headers["content-disposition"]).toMatch(
      /attachment; filename="xuat-du-lieu-org_admin-\d{4}-\d{2}-\d{2}\.csv"/,
    );
    const raw = file.rawPayload;
    expect([...raw.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = raw.toString("utf8");
    expect(text).toContain("'=HYPERLINK");
    expect(text).not.toMatch(/(^|,)=HYPERLINK/m);
    expect(text).not.toMatch(/argon2|password|\$argon/i);
  });

  it("XLSX export opens and contains the expected sheets", async () => {
    const { location } = await exportAndFetch(owner, "org_admin", "xlsx");
    const file = await owner.get(location);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(file.rawPayload as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["To chuc", "Chi nhanh", "Nhan su", "Vai tro"]);
  });

  it("branch manager: may export the audit log of the branch only; may not export org admin data", async () => {
    expect(
      (await manager.post("/api/v1/exports", { exportKey: "org_admin", format: "csv" })).statusCode,
    ).toBe(404);
    await owner.patch(`/api/v1/branches/${org.branchB}`, { phone: "0933333333", version: 1 });
    const { location } = await exportAndFetch(manager, "audit_events", "csv");
    const text = (await manager.get(location)).rawPayload.toString("utf8");
    expect(text).toContain("STT");
    const bNameRow = (
      await admin
        .selectFrom("branches")
        .select("name")
        .where("id", "=", org.branchB)
        .executeTakeFirstOrThrow()
    ).name;
    expect(text).not.toContain(bNameRow);
  });

  it("only the requester can see/download; link lasts 5 minutes; file expires after 24 h; step-up required", async () => {
    const { id, location } = await exportAndFetch(owner, "audit_events", "csv");
    const other = await signIn(admin, new Browser(env.app), env.clock, org.managerAUserId);
    expect((await other.get(`/api/v1/exports/${id}`)).statusCode).toBe(404);
    expect((await other.get(`/api/v1/exports/${id}/download`)).statusCode).toBe(404);
    env.clock.advance(5 * 60_000 + 1000);
    // The link is useless to anyone else (no session, or another person's session) and expires after 5 minutes.
    expect((await env.app.inject({ method: "GET", url: location })).statusCode).toBe(401);
    expect((await other.get(location)).statusCode).toBe(404);
    expect((await owner.get(location.replace(/.$/, "x"))).statusCode).toBe(404);
    expect((await owner.get(location)).statusCode).toBe(404);
    env.clock.advance(24 * 3600_000);
    // FR-086a (002 T200): export expiry is written and checked with the DATABASE clock, so 24 h pass in database time.
    await admin
      .updateTable("data_exports")
      .set({ expires_at: sql<Date>`now() - interval '1 second'` })
      .where("id", "=", id)
      .execute();
    await signIn(admin, owner, env.clock, org.ownerUserId);
    expect((await owner.get(`/api/v1/exports/${id}`)).json().status).toBe("expired");
    expect((await owner.get(`/api/v1/exports/${id}/download`)).statusCode).toBe(404);
    env.clock.advance(16 * 60_000);
    expect(
      (await owner.post("/api/v1/exports", { exportKey: "audit_events", format: "csv" })).json().code,
    ).toBe("reauth_required");
    const actions = (
      await admin
        .selectFrom("audit_events")
        .select("action")
        .where("organization_id", "=", org.orgId)
        .execute()
    ).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["export.requested", "export.downloaded"]));
  });

  it("an export whose requester lost the role before the job ran fails closed", async () => {
    const fresh = await signIn(admin, new Browser(env.app), env.clock, org.managerAUserId);
    const res = await fresh.post("/api/v1/exports", { exportKey: "audit_events", format: "csv" });
    expect(res.statusCode).toBe(201);
    await admin
      .updateTable("role_assignments")
      .set({ revoked_at: new Date() })
      .where("organization_id", "=", org.orgId)
      .where("role", "=", "branch_manager")
      .execute();
    await env.drain();
    const row = await admin
      .selectFrom("data_exports")
      .select(["status", "error_code"])
      .where("id", "=", res.json().id)
      .executeTakeFirstOrThrow();
    // 002 T193 (FR-065a): the job stage of the shared check refuses and audits the scope change.
    expect(row).toEqual({ status: "failed", error_code: "export_scope_changed" });
    const ev = await admin
      .selectFrom("audit_events")
      .select(["action", "outcome", "reason"])
      .where("target_id", "=", res.json().id)
      .where("action", "=", "export.scope_changed")
      .execute();
    expect(ev).toEqual([{ action: "export.scope_changed", outcome: "denied", reason: "job:role_lost" }]);
  });
});
