import { createHash, randomBytes } from "node:crypto";

/** 256-bit opaque tokens; only their SHA-256 is stored (R-05). */
export const newToken = (): string => randomBytes(32).toString("base64url");
export const hashToken = (token: string): Buffer => createHash("sha256").update(token).digest();
