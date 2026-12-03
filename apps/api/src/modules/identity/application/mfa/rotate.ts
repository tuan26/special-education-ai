import { type Kysely } from "kysely";
import type { DB } from "../../../../db/types.ts";
import { decryptSecret, encryptSecret, type MfaKeyRing } from "../../domain/totp.ts";

/** Rows per key version, so an operator knows when an old key can be removed (FR-035b, CHK043). */
export async function mfaKeyUsage(ownerDb: Kysely<DB>): Promise<Record<number, number>> {
  const rows = await ownerDb
    .selectFrom("mfa_factors")
    .select(["key_version"])
    .select((eb) => eb.fn.countAll<string>().as("n"))
    .where("deleted_at", "is", null)
    .groupBy("key_version")
    .execute();
  return Object.fromEntries(rows.map((r) => [r.key_version, Number(r.n)]));
}

/**
 * Re-encrypts every MFA secret not yet under `ring.current` (runs with the owner role, CLI only). Each row is
 * updated only if its version did not change meanwhile. Secrets never leave memory; nothing is logged here.
 */
export async function reencryptMfaSecrets(
  ownerDb: Kysely<DB>,
  ring: MfaKeyRing,
): Promise<{ updated: number; unreadable: number }> {
  const rows = await ownerDb
    .selectFrom("mfa_factors")
    .select(["id", "secret_enc", "key_version"])
    .where("key_version", "!=", ring.current)
    .execute();
  let updated = 0;
  let unreadable = 0;
  for (const r of rows) {
    let plain: Buffer;
    try {
      plain = decryptSecret(ring, r.secret_enc, r.key_version);
    } catch {
      unreadable += 1;
      continue;
    }
    const { enc, version } = encryptSecret(ring, plain);
    plain.fill(0);
    const res = await ownerDb
      .updateTable("mfa_factors")
      .set({ secret_enc: enc, key_version: version })
      .where("id", "=", r.id)
      .where("key_version", "=", r.key_version)
      .executeTakeFirst();
    updated += Number(res.numUpdatedRows);
  }
  return { updated, unreadable };
}
