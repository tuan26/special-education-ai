import type { AppConfig } from "./index.ts";

/** Versioned key rings (FR-035b): add *_V2 and bump `current` to rotate; old versions stay readable. */
export function keyRings(config: AppConfig) {
  return {
    mfa: { current: 1, keys: { 1: config.MFA_ENC_KEY_V1 } as Record<number, string> },
    fileSigning: config.FILE_SIGNING_KEY_V1,
    job: { current: "v1", keys: { v1: config.JOB_SIGNING_KEY_V1 } as Record<string, string> },
  };
}
