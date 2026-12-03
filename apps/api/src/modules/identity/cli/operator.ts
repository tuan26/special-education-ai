import { userInfo } from "node:os";

/**
 * Who ran a privileged CLI command (security review L7): SEA_OPERATOR if set (e.g. "Nguyễn A — ca trực"), else the
 * OS account (SUDO_USER when run with sudo). Recorded in the audit event; never a secret.
 */
export function operatorName(): string {
  const fromEnv = process.env.SEA_OPERATOR?.trim();
  if (fromEnv) return fromEnv.slice(0, 120);
  try {
    return process.env.SUDO_USER || userInfo().username;
  } catch {
    return "unknown";
  }
}
