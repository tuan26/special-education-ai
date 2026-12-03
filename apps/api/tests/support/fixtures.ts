import type { Kysely } from "kysely";
import { uuidv7 } from "uuidv7";
import type { DB } from "../../src/db/types.ts";

/**
 * Synthetic fixtures inserted with the admin (superuser) connection, which bypasses RLS.
 * All organizations are flagged is_synthetic (Constitution XI).
 */
export interface OrgFixture {
  orgId: string;
  branchA: string;
  branchB: string;
  ownerUserId: string;
  managerAUserId: string;
  teacherAUserId: string;
}

export async function createUser(admin: Kysely<DB>, label: string): Promise<string> {
  const id = uuidv7();
  await admin
    .insertInto("users")
    .values({
      id,
      email: `${label.toLowerCase()}-${id.slice(-8)}@example.test`,
      username: null,
      display_name: `Người dùng ${label}`,
      email_verified_at: new Date(),
    })
    .execute();
  return id;
}

export async function addMember(
  admin: Kysely<DB>,
  orgId: string,
  userId: string,
  roles: {
    role: "owner" | "branch_manager" | "specialist" | "teacher" | "parent" | "admin_staff";
    branchId?: string;
  }[],
  status: "active" | "deactivated" = "active",
): Promise<string> {
  const membershipId = uuidv7();
  await admin
    .insertInto("memberships")
    .values({
      id: membershipId,
      organization_id: orgId,
      user_id: userId,
      status,
      invited_by: null,
      activated_at: new Date(),
      deactivated_at: null,
      deactivated_by: null,
      deactivation_reason: null,
    })
    .execute();
  for (const r of roles) {
    await admin
      .insertInto("role_assignments")
      .values({
        id: uuidv7(),
        organization_id: orgId,
        membership_id: membershipId,
        role: r.role,
        branch_id: r.branchId ?? null,
        granted_by: null,
        revoked_at: null,
        revoked_by: null,
      })
      .execute();
  }
  return membershipId;
}

export async function createOrg(admin: Kysely<DB>, label: string): Promise<OrgFixture> {
  const orgId = uuidv7();
  await admin
    .insertInto("organizations")
    .values({
      id: orgId,
      name: `Trung tâm ${label}`,
      display_name: `Trung tâm ${label}`,
      contact_email: null,
      contact_phone: null,
      address: null,
      logo_file_id: null,
      is_synthetic: true,
      session_policy: "{}",
      settings: "{}",
    })
    .execute();
  const branchA = uuidv7();
  const branchB = uuidv7();
  await admin
    .insertInto("branches")
    .values([
      { id: branchA, organization_id: orgId, name: `${label} chi nhánh A`, address: null, phone: null },
      { id: branchB, organization_id: orgId, name: `${label} chi nhánh B`, address: null, phone: null },
    ])
    .execute();
  const ownerUserId = await createUser(admin, `${label}-owner`);
  const managerAUserId = await createUser(admin, `${label}-manager`);
  const teacherAUserId = await createUser(admin, `${label}-teacher`);
  await addMember(admin, orgId, ownerUserId, [{ role: "owner" }]);
  await addMember(admin, orgId, managerAUserId, [{ role: "branch_manager", branchId: branchA }]);
  await addMember(admin, orgId, teacherAUserId, [{ role: "teacher", branchId: branchA }]);
  return { orgId, branchA, branchB, ownerUserId, managerAUserId, teacherAUserId };
}
