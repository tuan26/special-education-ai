import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { dbAs } from "../support/db.ts";
import { TEST_PASSWORDS } from "../support/db-info.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import { signIn } from "../support/auth.ts";
import { Browser, createTestApp } from "../support/http.ts";

// CHK037: privileged actions performed through the CLI (platform admin bootstrap, incident session revocation)
// are audited with actor type platform_admin, a target and a reason, and refuse to run without required input.
const run = promisify(execFile);
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;

function cli(script: string, args: string[]) {
  const info = inject("db");
  return run("npx", ["tsx", script, "--", ...args], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      DATABASE_HOST: info.host,
      DATABASE_PORT: String(info.port),
      DATABASE_NAME: info.database,
      DB_MIGRATOR_PASSWORD: TEST_PASSWORDS.migrator,
      DB_APP_PLATFORM_PASSWORD: TEST_PASSWORDS.appPlatform,
      SEA_OPERATOR: "Vận hành giả lập",
      APP_ORIGIN: "http://localhost:3000",
    },
  });
}
const exitCode = (p: Promise<unknown>) =>
  p.then(
    () => 0,
    (e: { code?: number }) => e.code ?? -1,
  );

beforeAll(async () => {
  org = await createOrg(admin, "Cli");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const auditOf = (action: string, targetId: string) =>
  admin
    .selectFrom("audit_events")
    .select([
      "actor_type",
      "action",
      "target_type",
      "target_id",
      "outcome",
      "reason",
      "organization_id",
      "after",
    ])
    .where("action", "=", action)
    .where("target_id", "=", targetId)
    .execute();

describe("privileged CLI audit (CHK037)", () => {
  it("platform:add-admin grants the role and writes platform.admin_added; no default password is printed", async () => {
    const email = `qt-cli-${Date.now()}@example.test`;
    const { stdout } = await cli("src/modules/identity/cli/bootstrap-platform-admin.ts", [
      "--email",
      email,
      "--name",
      "QT giả lập",
    ]);
    expect(stdout).toMatch(/dat-lai-mat-khau\?token=/);
    expect(stdout).not.toMatch(/mật khẩu là|password:/i);
    const u = await admin
      .selectFrom("users")
      .select(["id", "password_hash"])
      .where("email", "=", email)
      .executeTakeFirstOrThrow();
    expect(u.password_hash).toBeNull();
    expect(
      await admin
        .selectFrom("platform_admins")
        .select("user_id")
        .where("user_id", "=", u.id)
        .executeTakeFirst(),
    ).toBeDefined();
    expect(await auditOf("platform.admin_added", u.id)).toEqual([
      {
        actor_type: "platform_admin",
        action: "platform.admin_added",
        target_type: "user",
        target_id: u.id,
        outcome: "success",
        reason: "cli_bootstrap",
        organization_id: null,
        after: { operator: "Vận hành giả lập" },
      },
    ]);
  });

  it("platform:add-admin refuses to run without email and name, and writes nothing", async () => {
    const before = (await admin.selectFrom("platform_admins").select("user_id").execute()).length;
    expect(
      await exitCode(
        cli("src/modules/identity/cli/bootstrap-platform-admin.ts", ["--email", "x@example.test"]),
      ),
    ).toBe(2);
    expect((await admin.selectFrom("platform_admins").select("user_id").execute()).length).toBe(before);
  });

  it("ops:revoke-sessions revokes the account's sessions and writes ops.sessions_revoked with the reason", async () => {
    const env = await createTestApp(appDb);
    const teacher = await signIn(admin, new Browser(env.app), env.clock, org.teacherAUserId);
    expect((await teacher.get("/api/v1/session")).statusCode).toBe(200);
    expect(
      await exitCode(
        cli("src/modules/identity/cli/revoke-sessions.ts", ["--user", org.teacherAUserId, "--reason", "x"]),
      ),
    ).toBe(2);
    const { stdout } = await cli("src/modules/identity/cli/revoke-sessions.ts", [
      "--user",
      org.teacherAUserId,
      "--reason",
      "Sự cố giả lập: nghi lộ thiết bị",
    ]);
    expect(stdout).toMatch(/Đã thu hồi \d+ phiên/);
    const open = await admin
      .selectFrom("sessions")
      .select("id")
      .where("user_id", "=", org.teacherAUserId)
      .where("revoked_at", "is", null)
      .execute();
    expect(open).toHaveLength(0);
    teacher.autoRefresh = false;
    expect((await teacher.get("/api/v1/branches")).statusCode).toBe(401);
    expect(await auditOf("ops.sessions_revoked", org.teacherAUserId)).toEqual([
      {
        actor_type: "platform_admin",
        action: "ops.sessions_revoked",
        target_type: "user",
        target_id: org.teacherAUserId,
        outcome: "success",
        reason: "Sự cố giả lập: nghi lộ thiết bị",
        organization_id: null,
        after: { operator: "Vận hành giả lập" },
      },
    ]);
  });

  it("ops:revoke-sessions --org also ends members' sessions left in no/other context; rejects malformed ids", async () => {
    expect(
      await exitCode(
        cli("src/modules/identity/cli/revoke-sessions.ts", ["--org", "not-a-uuid", "--reason", "Sự cố"]),
      ),
    ).toBe(2);
    const env = await createTestApp(appDb);
    const owner = await signIn(admin, new Browser(env.app), env.clock, org.ownerUserId);
    await admin
      .updateTable("sessions")
      .set({ active_organization_id: null, active_role: null })
      .where("user_id", "=", org.ownerUserId)
      .where("revoked_at", "is", null)
      .execute();
    await cli("src/modules/identity/cli/revoke-sessions.ts", [
      "--org",
      org.orgId,
      "--reason",
      "Sự cố giả lập cấp tổ chức",
    ]);
    const open = await admin
      .selectFrom("sessions")
      .select("id")
      .where("user_id", "=", org.ownerUserId)
      .where("revoked_at", "is", null)
      .execute();
    expect(open).toHaveLength(0);
    owner.autoRefresh = false;
    expect((await owner.get("/api/v1/session")).statusCode).toBe(401);
  });

  it("CLI audit events keep the platform audit chain intact", async () => {
    const broken = (
      await sql<{ broken: string | null }>`select audit_verify_chain(null) as broken`.execute(admin)
    ).rows[0]!.broken;
    expect(broken).toBeNull();
  });
});
