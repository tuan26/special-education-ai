import type { Kysely } from "kysely";
import { expect } from "vitest";
import type { DB } from "../../src/db/types.ts";
import { base32Decode, hashPassword, hotp, stepAt } from "../../src/modules/identity/index.ts";
import { newId } from "../../src/shared/ids.ts";
import type { Browser } from "./http.ts";

export const PASSWORD = "Mật khẩu thử nghiệm 2026";

/** Current TOTP code for a secret shown as "ABCD EFGH ..." at enrolment. */
export const totp = (secretDisplay: string, now: Date) => hotp(base32Decode(secretDisplay), stepAt(now));

/** Enrols MFA through the API; returns the secret and the recovery codes shown once. */
export async function enrolMfa(b: Browser, clock: { now(): Date; advance(ms: number): void }) {
  const setup = await b.post("/api/v1/auth/mfa/setup", {});
  expect(setup.statusCode).toBe(200);
  const { secretDisplay } = setup.json() as { secretDisplay: string };
  const confirm = await b.post("/api/v1/auth/mfa/setup/confirm", { code: totp(secretDisplay, clock.now()) });
  expect(confirm.statusCode).toBe(200);
  clock.advance(31_000); // next code step, so the next verification is not a replay
  return {
    secret: secretDisplay,
    recoveryCodes: (confirm.json() as { recoveryCodes: string[] }).recoveryCodes,
  };
}

/** Creates a platform administrator directly (as the bootstrap CLI would) with a known password. */
export async function createPlatformAdmin(
  admin: Kysely<DB>,
  label = "qtsaas",
): Promise<{ id: string; email: string }> {
  const id = newId();
  const email = `${label}-${id.slice(-8)}@example.test`;
  await admin
    .insertInto("users")
    .values({
      id,
      email,
      username: null,
      display_name: "Quản trị viên (giả lập)",
      password_hash: await hashPassword(PASSWORD),
      password_changed_at: null,
      email_verified_at: new Date(),
    })
    .execute();
  await admin.insertInto("platform_admins").values({ user_id: id, created_by: null }).execute();
  return { id, email };
}
