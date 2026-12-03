/**
 * Synthetic demo data (T100, FR-038, TC-40). NEVER real people: every name is marked "(giả lập)", every e-mail
 * ends with @example.test, every organization has is_synthetic = true. Refuses to run when APP_ENV=production.
 * Idempotent: running twice reuses the same records.
 */
import type { Kysely } from "kysely";
import { hashPassword } from "../../modules/identity/index.ts";
import { encryptSecret, newTotpSecret, secretDisplay } from "../../modules/identity/domain/totp.ts";
import type { DB } from "../types.ts";
import { newId } from "../../shared/ids.ts";

export const DEMO_PASSWORD = "Demo giả lập 2026!";

export interface SeedResult {
  accounts: { role: string; login: string; org: string; mfaSecret?: string }[];
  organizations: string[];
}

type Role = "owner" | "branch_manager" | "specialist" | "teacher" | "parent" | "admin_staff";

export async function seedSynthetic(
  owner: Kysely<DB>,
  opts: { appEnv: string; mfaRing: { current: number; keys: Record<number, string> } },
): Promise<SeedResult> {
  if (opts.appEnv === "production") throw new Error("Refusing to seed synthetic data in production");
  const pw = await hashPassword(DEMO_PASSWORD);
  const result: SeedResult = { accounts: [], organizations: [] };

  return owner.transaction().execute(async (trx) => {
    const user = async (
      key: string,
      name: string,
      opts2: { email?: string; username?: string; mfa?: boolean } = {},
    ) => {
      const email = opts2.email ?? null;
      const username = opts2.username ?? null;
      const existing = await trx
        .selectFrom("users")
        .select("id")
        .where((eb) => (email ? eb("email", "=", email) : eb("username", "=", username!)))
        .executeTakeFirst();
      const id = existing?.id ?? newId();
      if (!existing) {
        await trx
          .insertInto("users")
          .values({
            id,
            email,
            username,
            display_name: `${name} (giả lập)`,
            password_hash: pw,
            password_changed_at: new Date(),
            email_verified_at: email ? new Date() : null,
          })
          .execute();
        // Username accounts get their 5 account recovery codes, as a real activation sheet would (FR-013a(b)).
        if (username) {
          const batch = newId();
          for (let i = 0; i < 5; i++)
            await trx
              .insertInto("account_recovery_codes")
              .values({
                id: newId(),
                user_id: id,
                batch_id: batch,
                code_hash: await hashPassword(`DEMOACCOUNT${i}`),
                used_at: null,
              })
              .execute();
        }
      }
      let mfaSecret: string | undefined;
      if (opts2.mfa) {
        const has = await trx
          .selectFrom("mfa_factors")
          .select("id")
          .where("user_id", "=", id)
          .where("deleted_at", "is", null)
          .executeTakeFirst();
        if (!has) {
          const secret = newTotpSecret();
          const { enc, version } = encryptSecret(opts.mfaRing, secret);
          await trx
            .insertInto("mfa_factors")
            .values({
              id: newId(),
              user_id: id,
              label: "Điện thoại demo",
              secret_enc: enc,
              key_version: version,
              last_used_step: null,
              last_used_at: null,
              deleted_at: null,
              confirmed_at: new Date(),
            })
            .execute();
          for (let i = 0; i < 10; i++)
            await trx
              .insertInto("mfa_recovery_codes")
              .values({
                id: newId(),
                user_id: id,
                code_hash: await hashPassword(`DEMORECOVERY${String(i).padStart(2, "0")}`),
                used_at: null,
              })
              .execute();
          await trx.updateTable("users").set({ mfa_enabled: true }).where("id", "=", id).execute();
          mfaSecret = secretDisplay(secret);
        }
      }
      return { id, login: email ?? username!, mfaSecret };
    };

    const org = async (name: string, branches: string[]) => {
      const existing = await trx
        .selectFrom("organizations")
        .select("id")
        .where("name", "=", name)
        .executeTakeFirst();
      const orgId = existing?.id ?? newId();
      if (!existing)
        await trx
          .insertInto("organizations")
          .values({
            id: orgId,
            name,
            display_name: name,
            contact_email: "lienhe@example.test",
            contact_phone: null,
            address: "Địa chỉ giả lập",
            logo_file_id: null,
            is_synthetic: true,
            session_policy: "{}",
            settings: "{}",
          })
          .execute();
      const ids: string[] = [];
      for (const b of branches) {
        const found = await trx
          .selectFrom("branches")
          .select("id")
          .where("organization_id", "=", orgId)
          .where("name", "=", b)
          .executeTakeFirst();
        const id = found?.id ?? newId();
        if (!found)
          await trx
            .insertInto("branches")
            .values({ id, organization_id: orgId, name: b, address: `${b} — địa chỉ giả lập`, phone: null })
            .execute();
        ids.push(id);
      }
      result.organizations.push(name);
      return { orgId, branches: ids };
    };

    const member = async (orgId: string, userId: string, roles: { role: Role; branchId?: string }[]) => {
      const m = await trx
        .selectFrom("memberships")
        .select("id")
        .where("organization_id", "=", orgId)
        .where("user_id", "=", userId)
        .executeTakeFirst();
      const mid = m?.id ?? newId();
      if (!m)
        await trx
          .insertInto("memberships")
          .values({
            id: mid,
            organization_id: orgId,
            user_id: userId,
            status: "active",
            invited_by: null,
            activated_at: new Date(),
            deactivated_at: null,
            deactivated_by: null,
            deactivation_reason: null,
          })
          .execute();
      for (const r of roles) {
        const exists = await trx
          .selectFrom("role_assignments")
          .select("id")
          .where("membership_id", "=", mid)
          .where("role", "=", r.role)
          .where((eb) => (r.branchId ? eb("branch_id", "=", r.branchId) : eb("branch_id", "is", null)))
          .where("revoked_at", "is", null)
          .executeTakeFirst();
        if (!exists)
          await trx
            .insertInto("role_assignments")
            .values({
              id: newId(),
              organization_id: orgId,
              membership_id: mid,
              role: r.role,
              branch_id: r.branchId ?? null,
              granted_by: null,
              revoked_at: null,
              revoked_by: null,
            })
            .execute();
      }
    };

    const add = (role: string, u: { login: string; mfaSecret?: string | undefined }, orgName: string) =>
      result.accounts.push({
        role,
        login: u.login,
        org: orgName,
        ...(u.mfaSecret ? { mfaSecret: u.mfaSecret } : {}),
      });

    const qt = await user("qt", "Quản trị viên hệ thống", { email: "quantri@example.test", mfa: true });
    await trx
      .insertInto("platform_admins")
      .values({ user_id: qt.id, created_by: null })
      .onConflict((oc) => oc.doNothing())
      .execute();
    add("platform_admin", qt, "—");

    const A = await org("Trung tâm Ánh Dương (giả lập)", [
      "Cơ sở Quận 1",
      "Cơ sở Thủ Đức",
      "Cơ sở Bình Thạnh",
    ]);
    const B = await org("Trung tâm Hoa Mai (giả lập)", ["Cơ sở Cầu Giấy", "Cơ sở Hà Đông"]);
    const nameA = "Trung tâm Ánh Dương (giả lập)";
    const nameB = "Trung tâm Hoa Mai (giả lập)";

    const ownerA = await user("ownerA", "Chủ trung tâm Ánh Dương", {
      email: "chu.anhduong@example.test",
      mfa: true,
    });
    await member(A.orgId, ownerA.id, [{ role: "owner" }]);
    add("owner", ownerA, nameA);
    const mgr = await user("mgr", "Quản lý Quận 1", { email: "quanly.q1@example.test", mfa: true });
    await member(A.orgId, mgr.id, [{ role: "branch_manager", branchId: A.branches[0]! }]);
    add("branch_manager", mgr, nameA);
    const cg = await user("cg", "Chuyên gia Mai", { email: "chuyengia.mai@example.test" });
    await member(A.orgId, cg.id, [
      { role: "specialist", branchId: A.branches[0]! },
      { role: "specialist", branchId: A.branches[1]! },
    ]);
    add("specialist", cg, nameA);
    const gv = await user("gv", "Cô Lan", { username: "gv.demo01" });
    await member(A.orgId, gv.id, [{ role: "teacher", branchId: A.branches[0]! }]);
    add("teacher", gv, nameA);
    const ph = await user("ph", "Phụ huynh bé An", { username: "ph.demo01" });
    await member(A.orgId, ph.id, [{ role: "parent", branchId: A.branches[0]! }]);
    add("parent", ph, nameA);
    const hc = await user("hc", "Hành chính Thảo", { email: "hanhchinh.thao@example.test" });
    await member(A.orgId, hc.id, [{ role: "admin_staff", branchId: A.branches[0]! }]);
    add("admin_staff", hc, nameA);
    // Person with two roles in two organizations (role picker demo).
    const multi = await user("multi", "Chuyên gia Hùng", { email: "chuyengia.hung@example.test" });
    await member(A.orgId, multi.id, [{ role: "specialist", branchId: A.branches[2]! }]);
    await member(B.orgId, multi.id, [{ role: "teacher", branchId: B.branches[0]! }]);
    add("specialist + teacher (2 tổ chức)", multi, `${nameA} / ${nameB}`);

    const ownerB = await user("ownerB", "Chủ trung tâm Hoa Mai", {
      email: "chu.hoamai@example.test",
      mfa: true,
    });
    await member(B.orgId, ownerB.id, [{ role: "owner" }]);
    add("owner", ownerB, nameB);
    return result;
  });
}
