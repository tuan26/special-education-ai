import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "../../src/modules/identity/index.ts";
import { enrolMfa, PASSWORD } from "../support/auth.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import { Browser, createTestApp } from "../support/http.ts";
import { newId } from "../../src/shared/ids.ts";

// Security review M1 (permissions.md §4): a session that has not passed MFA yet (password only) cannot list or
// end the account's sessions, nor read or dismiss its security notifications.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;

beforeAll(async () => {
  org = await createOrg(admin, "Pending");
  await admin
    .updateTable("users")
    .set({ password_hash: await hashPassword(PASSWORD) })
    .where("id", "=", org.ownerUserId)
    .execute();
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("MFA-pending session (M1)", () => {
  it("session and notification routes answer mfa_required until the second factor is verified", async () => {
    const { app, clock } = await createTestApp(appDb);
    const email = (
      await admin
        .selectFrom("users")
        .select("email")
        .where("id", "=", org.ownerUserId)
        .executeTakeFirstOrThrow()
    ).email!;
    const first = new Browser(app);
    await first.login(email, PASSWORD);
    await enrolMfa(first, clock);
    const attacker = new Browser(app);
    expect((await attacker.login(email, PASSWORD)).json()).toMatchObject({ mfaRequired: true });
    const id = newId();
    for (const [method, url] of [
      ["GET", "/api/v1/me/sessions"],
      ["DELETE", "/api/v1/me/sessions?others=true"],
      ["DELETE", `/api/v1/me/sessions/${id}`],
      ["GET", "/api/v1/me/security-notifications"],
      ["POST", `/api/v1/me/security-notifications/${id}/read`],
    ] as const) {
      const res = await attacker.request({ method, url, ...(method === "POST" ? { payload: {} } : {}) });
      expect([url, res.statusCode, res.json().code]).toEqual([url, 403, "mfa_required"]);
    }
    expect((await first.get("/api/v1/me/sessions")).statusCode).toBe(200);
  });
});
