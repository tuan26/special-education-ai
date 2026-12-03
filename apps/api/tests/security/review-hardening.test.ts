import { randomBytes } from "node:crypto";
import { sql } from "kysely";
import { uuidv7 } from "uuidv7";
import { afterAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../src/db/context.ts";
import { dbAs } from "../support/db.ts";
import { createOrg } from "../support/fixtures.ts";

// Independent security review 2026-12-03, findings L4 and L5 (migration 0013).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
const platformDb = dbAs("app_platform");
afterAll(async () => {
  await Promise.all([admin.destroy(), appDb.destroy(), platformDb.destroy()]);
});

const ownerInvite = (orgId: string) => {
  const id = uuidv7();
  return {
    id,
    organization_id: orgId,
    kind: "email_invite" as const,
    email: `owner-${id.slice(-8)}@example.test`,
    user_id: null,
    intended_roles: JSON.stringify([{ role: "owner", branchId: null }]),
    token_hash: randomBytes(32),
    expires_at: new Date(Date.now() + 86_400_000),
    used_at: null,
    revoked_at: null,
    created_by: null,
  };
};

describe("L5: platform owner invitations", () => {
  it("the platform role can invite an owner only into an organization without an active owner", async () => {
    const withOwner = await createOrg(admin, "L5a");
    await expect(
      platformDb.insertInto("invitations").values(ownerInvite(withOwner.orgId)).execute(),
    ).rejects.toThrow(/row-level security/);

    const fresh = uuidv7();
    await admin
      .insertInto("organizations")
      .values({
        id: fresh,
        name: "Trung tâm L5 mới (giả lập)",
        display_name: "Trung tâm L5 mới (giả lập)",
        contact_email: null,
        contact_phone: null,
        address: null,
        logo_file_id: null,
        is_synthetic: true,
        session_policy: "{}",
        settings: "{}",
      })
      .execute();
    await platformDb.insertInto("invitations").values(ownerInvite(fresh)).execute();
    expect(
      await admin.selectFrom("invitations").select("id").where("organization_id", "=", fresh).execute(),
    ).toHaveLength(1);
  });
});

describe("L4: revoking a member's sessions", () => {
  it("ends the member's sessions in this organization and in no context, but not a platform-context session", async () => {
    const org = await createOrg(admin, "L4");
    const now = new Date();
    const session = (orgId: string | null, platform: boolean) => ({
      id: uuidv7(),
      user_id: org.teacherAUserId,
      access_token_hash: randomBytes(32),
      access_expires_at: new Date(now.getTime() + 600_000),
      refresh_family_id: uuidv7(),
      active_organization_id: orgId,
      active_role: orgId ? "teacher" : null,
      platform_context: platform,
      mfa_verified_at: null,
      last_auth_at: now,
      last_seen_at: now,
      idle_timeout_seconds: 3600,
      absolute_expires_at: new Date(now.getTime() + 3_600_000),
      device_id_hash: null,
      user_agent_summary: null,
      ip_address: null,
      revoked_at: null,
      revoked_reason: null,
    });
    const inOrg = session(org.orgId, false);
    const noContext = session(null, false);
    const platform = session(null, true);
    await admin.insertInto("sessions").values([inOrg, noContext, platform]).execute();

    const n = await withDbContext(
      appDb,
      { organizationId: org.orgId, userId: org.ownerUserId },
      async (trx) => {
        return (
          await sql<{
            n: number;
          }>`select tenancy_revoke_member_sessions(${org.teacherAUserId}::uuid, 'deactivated') as n`.execute(
            trx,
          )
        ).rows[0]!.n;
      },
    );
    expect(n).toBe(2);
    const rows = await admin
      .selectFrom("sessions")
      .select(["id", "revoked_at"])
      .where("id", "in", [inOrg.id, noContext.id, platform.id])
      .execute();
    const revoked = Object.fromEntries(rows.map((r) => [r.id, r.revoked_at !== null]));
    expect(revoked).toEqual({ [inOrg.id]: true, [noContext.id]: true, [platform.id]: false });
  });
});
