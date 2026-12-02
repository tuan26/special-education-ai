import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "../../src/modules/identity/index.ts";
import { PASSWORD } from "../support/auth.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";

// TC-20 (FR-025), TC-59 (FR-025a): platform administrators see administration data only — enforced in the API
// AND in the database role app_platform; /platform/* only works in platform context.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
const platformDb = dbAs("app_platform");
let org: OrgFixture;

beforeAll(async () => {
  org = await createOrg(admin, "PlatIso");
  await admin
    .updateTable("users")
    .set({ password_hash: await hashPassword(PASSWORD) })
    .where("id", "=", org.teacherAUserId)
    .execute();
});
afterAll(async () => {
  await Promise.all([admin.destroy(), appDb.destroy(), platformDb.destroy()]);
});

describe("app_platform database role", () => {
  it("cannot read tenant tables or personal data", async () => {
    for (const t of [
      "branches",
      "memberships",
      "role_assignments",
      "invitations",
      "account_replacements",
      "file_objects",
      "data_exports",
      "users",
      "sessions",
      "mfa_factors",
      "security_notifications",
    ]) {
      const res = await sql`select count(*)::int as n from ${sql.table(t)}`.execute(platformDb).then(
        (r) => ({ ok: true, n: (r.rows[0] as { n: number }).n }),
        (e: Error) => ({ ok: false, msg: e.message }),
      );
      if (res.ok) expect({ table: t, n: (res as { n: number }).n }).toEqual({ table: t, n: 0 });
      else expect((res as { msg: string }).msg).toMatch(/permission denied/);
    }
  });

  it("sees only allowed organization columns and aggregate counts", async () => {
    await expect(sql`select settings from organizations limit 1`.execute(platformDb)).rejects.toThrow(
      /permission denied/,
    );
    const stats = await platformDb
      .selectFrom("v_org_admin_stats")
      .selectAll()
      .where("organization_id", "=", org.orgId)
      .executeTakeFirstOrThrow();
    expect(Number(stats.branch_count)).toBe(2);
    expect(Number(stats.member_count)).toBe(3);
  });

  it("reads only platform-level audit events", async () => {
    const rows = await platformDb.selectFrom("audit_events").select("organization_id").execute();
    expect(rows.every((r) => r.organization_id === null)).toBe(true);
  });

  it("can create only an owner invitation, never other roles", async () => {
    const bad = sql`insert into invitations (id, organization_id, kind, email, intended_roles, token_hash, expires_at)
      values (gen_random_uuid(), ${org.orgId}::uuid, 'email_invite', 'x@example.test', '[{"role":"teacher","branchId":null}]', '\\x01', now() + interval '1 day')`;
    await expect(bad.execute(platformDb)).rejects.toThrow(/row-level security/);
  });
});
