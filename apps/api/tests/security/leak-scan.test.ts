import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../support/db.ts";
import { runFullScenario } from "../support/scenario.ts";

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
