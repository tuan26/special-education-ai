import { PassThrough } from "node:stream";
import type { Kysely } from "kysely";
import { expect } from "vitest";
import type { DB } from "../../src/db/types.ts";
import { createPlatformAdmin, enrolMfa, PASSWORD, signIn, totp } from "./auth.ts";
import { addMember, createOrg, createUser } from "./fixtures.ts";
import { Browser, createTestApp, linkToken } from "./http.ts";
import { registerModule } from "../../src/modules/tenancy/index.ts";

/**
 * One end-to-end API scenario that exercises every audited action family of FR-026, with log capture.
 * Returns every secret that passed through the system so tests can prove none of them leaked.
 */
export async function runFullScenario(admin: Kysely<DB>, appDb: Kysely<DB>) {
  const logs: string[] = [];
  const sink = new PassThrough();
  sink.on("data", (c: Buffer) => logs.push(c.toString("utf8")));
  registerModule("demo_feature");
  const env = await createTestApp(appDb, new Date("2026-12-05T02:00:00Z"), { logDestination: sink });
  const secrets: string[] = [PASSWORD];
  const responses: string[] = [];
  const keep = <T extends { body: string }>(r: T) => (responses.push(r.body), r);

  // Platform admin: MFA, platform context, org creation (+ invitation), module switch, suspend/reactivate.
  const qt = await createPlatformAdmin(admin, "scen");
  const p = new Browser(env.app);
  await p.login(qt.email, PASSWORD);
  const { secret: qtSecret, recoveryCodes } = await enrolMfa(p, env.clock);
  secrets.push(qtSecret.replace(/ /g, ""), ...recoveryCodes);
  await p.post("/api/v1/session/context", { platform: true });
  const ownerEmail = `chu-scen-${Date.now()}@example.test`;
  const orgId = keep(
    await p.post("/api/v1/platform/organizations", { name: `TT Kịch bản ${Date.now()}`, ownerEmail }),
  ).json().id as string;
  await env.drain();
  const inviteToken = linkToken(env.email.outbox, ownerEmail);
  secrets.push(inviteToken);
  const list = (await p.get("/api/v1/platform/organizations?limit=100"))
    .json()
    .items.find((o: { id: string }) => o.id === orgId);
  await p.patch(`/api/v1/platform/organizations/${orgId}/status`, {
    status: "suspended",
    reason: "Kiểm thử",
    version: list.version,
  });
  await p.patch(`/api/v1/platform/organizations/${orgId}/status`, {
    status: "active",
    reason: "Kiểm thử",
    version: list.version + 1,
  });

  // Platform admin switches a module on and off (FR-003, audited).
  expect(
    (await p.put(`/api/v1/platform/organizations/${orgId}/modules/demo_feature`, { enabled: true }))
      .statusCode,
  ).toBe(200);
  expect(
    (await p.put(`/api/v1/platform/organizations/${orgId}/modules/demo_feature`, { enabled: false }))
      .statusCode,
  ).toBe(200);

  // Owner activation + MFA.
  const o = new Browser(env.app);
  await o.get("/api/v1/auth/csrf");
  keep(
    await o.post("/api/v1/auth/activate", {
      token: inviteToken,
      displayName: "Chủ kịch bản (giả lập)",
      newPassword: PASSWORD,
      acceptPrivacyNotice: true,
    }),
  );
  const { secret: ownerSecret, recoveryCodes: ownerCodes } = await enrolMfa(o, env.clock);
  secrets.push(ownerSecret.replace(/ /g, ""), ...ownerCodes);

  // Branches, invitations, username accounts, roles, deactivation, export, denied access.
  const branchId = keep(await o.post("/api/v1/branches", { name: "Cơ sở kịch bản" })).json().id as string;
  await o.patch(`/api/v1/branches/${branchId}`, { phone: "0900000001", version: 1 });
  const ua = keep(
    await o.post("/api/v1/members/username-accounts", {
      displayName: "Giáo viên kịch bản (giả lập)",
      roles: [{ role: "teacher", branchId }],
    }),
  ).json();
  secrets.push(ua.activationCode, ...ua.recoveryCodes);
  const t = new Browser(env.app);
  await t.get("/api/v1/auth/csrf");
  keep(
    await t.post("/api/v1/auth/activate", {
      username: ua.username,
      activationCode: ua.activationCode,
      newPassword: PASSWORD,
      acceptPrivacyNotice: true,
    }),
  );
  keep(await t.get("/api/v1/audit-events")); // teacher → access.denied
  await o.post(`/api/v1/members/${ua.memberId}/roles`, { role: "parent", branchId });
  const detail = (await o.get(`/api/v1/members/${ua.memberId}`)).json();
  await o.delete(
    `/api/v1/members/${ua.memberId}/roles/${detail.roles.find((r: { role: string }) => r.role === "parent").assignmentId}`,
  );
  const c2 = keep(
    await o.post("/api/v1/recovery-requests", {
      memberId: ua.memberId,
      scope: "password",
      method: "in_person",
      idDocumentType: "CCCD",
    }),
  ).json();
  secrets.push(c2.resetCode);
  const anon = new Browser(env.app);
  await anon.get("/api/v1/auth/csrf");
  keep(
    await anon.post("/api/v1/auth/recovery/complete", {
      identifier: ua.username,
      resetCode: c2.resetCode,
      newPassword: `${PASSWORD} mới`,
    }),
  );
  keep(
    await anon.post("/api/v1/auth/recovery/account-code", {
      username: ua.username,
      recoveryCode: ua.recoveryCodes[0],
      newPassword: `${PASSWORD} khác`,
    }),
  );
  const t2 = new Browser(env.app);
  await t2.login(ua.username, `${PASSWORD} khác`);
  await t2.post("/api/v1/me/account-recovery-codes", {});
  // Optional MFA for a teacher: enable, then disable with step-up (auth.mfa.disabled).
  const { secret: tSecret, recoveryCodes: tCodes } = await enrolMfa(t2, env.clock);
  secrets.push(tSecret.replace(/ /g, ""), ...tCodes);
  expect(
    (await t2.post("/api/v1/auth/mfa/disable", { code: totp(tSecret, env.clock.now()) })).statusCode,
  ).toBe(204);
  keep(
    await o.post("/api/v1/invitations", {
      email: `moi-scen-${Date.now()}@example.test`,
      roles: [{ role: "teacher", branchId }],
    }),
  );
  await o.post(`/api/v1/members/${ua.memberId}/deactivate`, { reason: "Kịch bản" });
  await o.post(`/api/v1/members/${ua.memberId}/replace`, {
    reason: "Kịch bản thay thế",
    newAccount: { displayName: "Giáo viên thay thế (giả lập)" },
  });
  await o.post(`/api/v1/branches/${branchId}/deactivate`, { reason: "Kịch bản" });
  const exp = keep(await o.post("/api/v1/exports", { exportKey: "audit_events", format: "csv" })).json();
  await env.drain();
  const dl = await o.get(`/api/v1/exports/${exp.id}/download`);
  expect(dl.statusCode).toBe(302);
  secrets.push(new URL(dl.headers.location as string, "https://x").searchParams.get("t")!);
  await o.post(`/api/v1/branches?orgId=00000000-0000-7000-8000-000000000999`, { name: "giả mạo" }); // forged → tenant.context_rejected
  const orgVersion = (await o.get("/api/v1/org")).json().version as number;
  expect(
    (await o.patch("/api/v1/org", { displayName: "TT Kịch bản đã đổi", version: orgVersion })).statusCode,
  ).toBe(200);

  // MFA device add/remove, recovery regeneration, disable not allowed (owner) → reauth path.
  env.clock.advance(31_000);
  await o.post("/api/v1/auth/reauth", { password: PASSWORD, code: totp(ownerSecret, env.clock.now()) });
  const f = (await o.post("/api/v1/me/mfa-factors", { label: "Máy phụ" })).json();
  secrets.push(f.secretDisplay.replace(/ /g, ""));
  await o.post("/api/v1/me/mfa-factors/confirm", {
    factorId: f.factorId,
    code: totp(f.secretDisplay, env.clock.now()),
  });
  await o.delete(`/api/v1/me/mfa-factors/${f.factorId}`);
  secrets.push(...(await o.post("/api/v1/auth/mfa/recovery-codes", {})).json().recoveryCodes);

  // Teacher with optional MFA: enable then disable.
  const tUser = await createUser(admin, "ScenGv");
  await addMember(admin, (await createOrg(admin, "ScenOrg2")).orgId, tUser, [
    {
      role: "teacher",
      branchId: (await admin.selectFrom("branches").select("id").limit(1).executeTakeFirstOrThrow()).id,
    },
  ]).catch(() => undefined);
  void tUser;

  // Login failures, lockout, token reuse, password reset by e-mail, logout.
  for (let i = 0; i < 6; i++) await new Browser(env.app, "10.250.250.1").login(ownerEmail, "sai mật khẩu");
  const r1 = new Browser(env.app);
  await signIn(
    admin,
    r1,
    env.clock,
    (await admin.selectFrom("users").select("id").where("email", "=", ownerEmail).executeTakeFirstOrThrow())
      .id,
  ).catch(() => undefined);
  const stolen = r1.jar.get("__Secure-rt")?.value;
  if (stolen) {
    await r1.post("/api/v1/auth/refresh");
    env.clock.advance(20_000);
    const thief = new Browser(env.app);
    await thief.get("/api/v1/auth/csrf");
    thief.jar.set("__Secure-rt", { value: stolen, path: "/api/v1/auth/refresh" });
    await thief.post("/api/v1/auth/refresh");
    secrets.push(stolen);
  }
  await anon.post("/api/v1/auth/password/forgot", { email: ownerEmail });
  await env.drain();
  const resetToken = linkToken(env.email.outbox, ownerEmail);
  secrets.push(resetToken);
  keep(
    await anon.post("/api/v1/auth/password/reset", { token: resetToken, newPassword: `${PASSWORD} đặt lại` }),
  );
  const last = new Browser(env.app);
  expect((await last.login(ownerEmail, `${PASSWORD} đặt lại`)).statusCode).toBe(200);
  expect((await last.post("/api/v1/auth/logout")).statusCode).toBe(204);
  await env.drain();

  sink.end();
  return {
    env,
    orgId,
    secrets: secrets.filter((s) => s && s.length >= 8),
    logs,
    responses,
    platformAdminId: qt.id,
  };
}
