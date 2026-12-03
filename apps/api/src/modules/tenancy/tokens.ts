import { createHash, randomBytes } from "node:crypto";

/** Same token format as identity (256-bit, only SHA-256 stored). Kept local to avoid a module cycle. */
export const newToken = (): string => randomBytes(32).toString("base64url");
export const hashToken = (token: string): Buffer => createHash("sha256").update(token).digest();
