import { PgBoss } from "pg-boss";
import type { Envelope, JobQueue } from "./jobs.ts";

export const QUEUE_SCHEMA = "pgboss";

/**
 * pg-boss adapter. The schema is created by migrations (owner role); runtime roles never run DDL,
 * so automatic migration/schema creation is disabled.
 */
export function createPgBoss(connection: {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}) {
  return new PgBoss({
    ...connection,
    schema: QUEUE_SCHEMA,
    migrate: false,
    createSchema: false,
    schedule: false,
    supervise: false,
  });
}

export function pgBossQueue(boss: PgBoss): JobQueue {
  return {
    send: (name: string, data: Envelope, options: { singletonKey: string }) =>
      boss.send(name, data as unknown as object, {
        singletonKey: options.singletonKey,
        retryLimit: 5,
        retryBackoff: true,
      }),
  };
}

/**
 * Queues use the `exclusive` policy: at most one queued-or-active job per idempotency key.
 * Completed jobs may be re-sent later, so handlers MUST remain idempotent (Constitution: background jobs).
 */
export async function ensureQueue(boss: PgBoss, name: string): Promise<void> {
  const existing = await boss.getQueue(name);
  if (!existing) await boss.createQueue(name, { policy: "exclusive" });
}
