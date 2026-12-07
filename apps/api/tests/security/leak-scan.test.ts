import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../support/db.ts";
import { runFullScenario } from "../support/scenario.ts";
import { findMarker, markerNeedles, MARK, runScenario002, type Scenario002 } from "./scenario-002.ts";

// TC-12, TC-39 (FR-029, FR-032, FR-032a): after a full scenario, no password, token, one-time code, recovery code
// or TOTP secret appears in audit events, operational error events, security notifications, the job queue or logs;
// identifiers are not sequential; error responses do not echo secrets.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let run: Awaited<ReturnType<typeof runFullScenario>>;

beforeAll(async () => {
  run = await runFullScenario(admin, appDb);
}, 120_000);
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const norm = (s: string) => s.replace(/[-\s]/g, "").toUpperCase();
function assertClean(haystack: string, where: string) {
  const H = norm(haystack);
  for (const s of run.secrets) expect(H.includes(norm(s)), `${where} contains a secret`).toBe(false);
}

describe("leak scan", () => {
  it("collected secrets from the scenario", () => {
    expect(run.secrets.length).toBeGreaterThan(30);
    expect(run.logs.length).toBeGreaterThan(20);
  });
  it("audit events contain no secrets", async () => {
    assertClean(JSON.stringify(await admin.selectFrom("audit_events").selectAll().execute()), "audit_events");
  });
  it("operational error events and security notifications contain no secrets", async () => {
    assertClean(
      JSON.stringify(await admin.selectFrom("ops_error_events").selectAll().execute()),
      "ops_error_events",
    );
    assertClean(
      JSON.stringify(await admin.selectFrom("security_notifications").selectAll().execute()),
      "security_notifications",
    );
  });
  it("structured logs contain no secrets, cookies or authorization headers", () => {
    const all = run.logs.join("\n");
    assertClean(all, "logs");
    expect(all).not.toMatch(/__Host-at=|__Secure-rt=|x-csrf-token":"[^[]/i);
  });
  it("the job queue never carried a secret", () => {
    assertClean(JSON.stringify(run.env.queue.sent), "job queue");
  });
  it("error responses never echo secrets", () => {
    const errors = run.responses.filter((r) => r.includes('"status":4') || r.includes('"status":5'));
    for (const e of errors) assertClean(e, "error response");
  });
  it("identifiers are UUIDs, not sequential numbers", async () => {
    const ids = (await admin.selectFrom("audit_events").select("id").limit(20).execute()).map((r) => r.id);
    for (const id of ids)
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

// T157 (TC-17, FR-072, FR-076): Feature 002 surfaces. Child name, date of birth, guardian name/phone, profile notes,
// external-assessment content, an uploaded file name and a rejected S2 import value (FQ-3) — all synthetic markers —
// never reach logs, audit, error events, notifications, e-mails, the job queue or timeline summaries.
describe("leak scan — Feature 002 child data", () => {
  let s: Scenario002;
  const needles = markerNeedles();
  const clean = (haystack: string, where: string, list = needles) =>
    expect(findMarker(haystack, list), `${where} contains child data`).toBeNull();

  beforeAll(async () => {
    s = await runScenario002(admin, appDb);
  }, 180_000);

  it("the scenario really carried the markers through the system", async () => {
    expect(s.logs.length).toBeGreaterThan(20);
    expect(s.queued.length).toBeGreaterThan(3);
    const stored = await admin
      .selectFrom("students")
      .select("full_name")
      .where("id", "=", s.studentId)
      .executeTakeFirstOrThrow();
    expect(stored.full_name).toBe(MARK.renamed);
    const doc = await admin
      .selectFrom("audit_events")
      .select("action")
      .where("organization_id", "=", s.w.org.orgId)
      .execute();
    expect(doc.map((d) => d.action)).toEqual(
      expect.arrayContaining(["student.created", "student.s3.created", "student.document.uploaded"]),
    );
  });
  it("positive control: the scan finds the markers where they are legitimately stored", async () => {
    const tables = await Promise.all([
      admin.selectFrom("students").select("full_name").where("id", "=", s.studentId).execute(),
      admin
        .selectFrom("student_details")
        .select("date_of_birth")
        .where("student_id", "=", s.studentId)
        .execute(),
      admin
        .selectFrom("student_profile_items")
        .select("content")
        .where("student_id", "=", s.studentId)
        .execute(),
      admin
        .selectFrom("guardians")
        .select("full_name")
        .where("organization_id", "=", s.w.org.orgId)
        .execute(),
    ]);
    for (const t of tables) expect(findMarker(JSON.stringify(t), needles)).not.toBeNull();
  });
  it("structured logs contain no child data (names, date of birth, notes, file names, S2 values, query strings)", () => {
    clean(s.logs.join("\n"), "logs");
  });
  it("audit events of the organization contain no child data", async () => {
    const rows = await admin
      .selectFrom("audit_events")
      .selectAll()
      .where("organization_id", "=", s.w.org.orgId)
      .execute();
    clean(JSON.stringify(rows), "audit_events");
  });
  it("operational error events and security notifications contain no child data", async () => {
    clean(
      JSON.stringify(await admin.selectFrom("ops_error_events").selectAll().execute()),
      "ops_error_events",
    );
    clean(
      JSON.stringify(await admin.selectFrom("security_notifications").selectAll().execute()),
      "security_notifications",
    );
  });
  it("in-app notifications and e-mails contain no child data", async () => {
    clean(
      JSON.stringify(
        await admin
          .selectFrom("in_app_notifications")
          .selectAll()
          .where("organization_id", "=", s.w.org.orgId)
          .execute(),
      ),
      "in_app_notifications",
    );
    clean(JSON.stringify(s.w.env.email.outbox), "e-mail outbox");
  });
  it("timeline summaries carry no content", async () => {
    const rows = await admin
      .selectFrom("timeline_events")
      .select(["event_type", "summary_params"])
      .where("organization_id", "=", s.w.org.orgId)
      .execute();
    expect(rows.length).toBeGreaterThan(3);
    clean(JSON.stringify(rows), "timeline_events");
  });
  it("the job queue never carried child data", () => {
    clean(s.queued.join("\n"), "job queue");
  });
  it("the rejected S2 import value is not staged, reported or returned (FQ-3)", async () => {
    const staged = await admin
      .selectFrom("import_rows")
      .select(["raw", "normalized", "filled_fields", "rejected_fields", "issues"])
      .where("batch_id", "=", s.batchId)
      .execute();
    expect(staged.length).toBe(1);
    clean(JSON.stringify(staged), "import_rows", [MARK.s2Rejected]);
    const owner = await s.w.as("owner");
    const rows = await owner.get(`/api/v1/imports/${s.batchId}/rows?limit=50`);
    expect(rows.statusCode).toBe(200);
    expect(rows.body).not.toContain(MARK.s2Rejected);
    expect(rows.json().items[0].rejectedFields[0]).toMatchObject({ reason: "consent_missing" });
  });
  it("error responses never echo sensitive content or query strings", () => {
    const errors = s.responses.filter((r) => /"status":[45]\d\d/.test(r));
    expect(errors.length).toBeGreaterThan(0);
    const contentMarkers = [MARK.verbatim, MARK.recommendation, MARK.safety, MARK.queryName, MARK.s2Rejected];
    for (const e of errors) clean(e, "error response", contentMarkers);
  });
});
