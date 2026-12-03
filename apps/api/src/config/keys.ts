import type { AppConfig } from "./index.ts";

type KeyConfig = Pick<
  AppConfig,
  | "MFA_ENC_KEY_V1"
  | "MFA_ENC_KEY_V2"
  | "MFA_ENC_KEY_CURRENT"
  | "JOB_SIGNING_KEY_V1"
  | "JOB_SIGNING_KEY_V2"
  | "JOB_SIGNING_KEY_CURRENT"
  | "FILE_SIGNING_KEY_V1"
>;

/**
 * Versioned key rings (FR-035b, CHK043). To rotate: set *_V2, switch *_CURRENT, restart, re-encrypt MFA
 * secrets (`ops:reencrypt-mfa`), and remove the old key only when nothing still uses it. Old versions stay
 * readable while configured. Errors name the setting only, never a value.
 */
export function keyRings(config: KeyConfig) {
  const mfaKeys: Record<number, string> = {};
  if (config.MFA_ENC_KEY_V1) mfaKeys[1] = config.MFA_ENC_KEY_V1;
  if (config.MFA_ENC_KEY_V2) mfaKeys[2] = config.MFA_ENC_KEY_V2;
  if (!mfaKeys[config.MFA_ENC_KEY_CURRENT]) throw new Error("Invalid configuration: MFA_ENC_KEY_CURRENT");
  const jobKeys: Record<string, string> = { v1: config.JOB_SIGNING_KEY_V1 };
  if (config.JOB_SIGNING_KEY_V2) jobKeys.v2 = config.JOB_SIGNING_KEY_V2;
  if (!jobKeys[config.JOB_SIGNING_KEY_CURRENT])
    throw new Error("Invalid configuration: JOB_SIGNING_KEY_CURRENT");
  return {
    mfa: { current: config.MFA_ENC_KEY_CURRENT, keys: mfaKeys },
    fileSigning: config.FILE_SIGNING_KEY_V1,
    job: { current: config.JOB_SIGNING_KEY_CURRENT, keys: jobKeys },
  };
}
