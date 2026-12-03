import { createHash } from "node:crypto";
import type { Kysely } from "kysely";
import type { DB } from "../../../db/types.ts";
import { newId } from "../../../shared/ids.ts";

/** ErrorReporter (T032, R-17). Default adapter stores a fingerprint + redacted message, never tenant data. */
export interface ErrorReporter {
  capture(err: unknown, meta: { source: "api" | "worker" | "web" }): Promise<void>;
}

const MAX_MESSAGE = 300;

export function redactMessage(message: string): string {
  return message
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[id]")
    .replace(/\b\d{6,}\b/g, "[number]")
    .slice(0, MAX_MESSAGE);
}

export function createDbErrorReporter(db: Kysely<DB>): ErrorReporter {
  return {
    async capture(err, meta) {
      const name = err instanceof Error ? err.name : "UnknownError";
      const message = redactMessage(err instanceof Error ? err.message : String(err));
      const fingerprint = createHash("sha256")
        .update(`${meta.source}:${name}:${message}`)
        .digest("hex")
        .slice(0, 32);
      await db
        .insertInto("ops_error_events")
        .values({ id: newId(), source: meta.source, fingerprint, message_redacted: `${name}: ${message}` })
        .execute();
    },
  };
}
