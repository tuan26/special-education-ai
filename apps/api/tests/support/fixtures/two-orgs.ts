import type { Kysely } from "kysely";
import type { DB } from "../../../src/db/types.ts";
import { newId } from "../../../src/shared/ids.ts";
import { addMember, createOrg, createUser, type OrgFixture } from "../fixtures.ts";

/**
 * Two synthetic organizations (is_synthetic = true), two branches each, every role, plus one open invitation
 * per organization (T065). Used by the isolation suites.
 */
export interface IsolationOrg extends OrgFixture {
  specialistBUserId: string;
  parentAUserId: string;
  adminStaffUserId: string;
  invitationId: string;
  memberIds: Record<string, string>;
  assignmentId: string;
}

export async function twoOrgs(
  admin: Kysely<DB>,
  label: string,
): Promise<{ a: IsolationOrg; b: IsolationOrg }> {
  const build = async (suffix: string): Promise<IsolationOrg> => {
    const o = await createOrg(admin, `${label}${suffix}`);
    const specialistBUserId = await createUser(admin, `${label}${suffix}-cg`);
    const parentAUserId = await createUser(admin, `${label}${suffix}-ph`);
    const adminStaffUserId = await createUser(admin, `${label}${suffix}-hc`);
    await addMember(admin, o.orgId, specialistBUserId, [{ role: "specialist", branchId: o.branchB }]);
    await addMember(admin, o.orgId, parentAUserId, [{ role: "parent", branchId: o.branchA }]);
    await addMember(admin, o.orgId, adminStaffUserId, [{ role: "admin_staff", branchId: o.branchA }]);
    const invitationId = newId();
    await admin
      .insertInto("invitations")
      .values({
        id: invitationId,
        organization_id: o.orgId,
        kind: "email_invite",
        email: `moi-${invitationId.slice(-8)}@example.test`,
        user_id: null,
        intended_roles: JSON.stringify([{ role: "teacher", branchId: o.branchA }]),
        token_hash: Buffer.from(invitationId),
        expires_at: new Date(Date.now() + 86_400_000 * 30),
        used_at: null,
        revoked_at: null,
        created_by: null,
      })
      .execute();
    const memberships = await admin
      .selectFrom("memberships")
      .select(["id", "user_id"])
      .where("organization_id", "=", o.orgId)
      .execute();
    const memberIds = Object.fromEntries(memberships.map((m) => [m.user_id, m.id]));
    const assignment = await admin
      .selectFrom("role_assignments")
      .select("id")
      .where("membership_id", "=", memberIds[o.teacherAUserId]!)
      .executeTakeFirstOrThrow();
    return {
      ...o,
      specialistBUserId,
      parentAUserId,
      adminStaffUserId,
      invitationId,
      memberIds,
      assignmentId: assignment.id,
    };
  };
  return { a: await build("A"), b: await build("B") };
}
