import type { OrgRole } from "@sea/contracts";
import type { Kysely, Transaction } from "kysely";
import { z } from "zod";
import type { DB } from "../../../db/types.ts";
import type { TenantContext } from "../../authz/index.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import { withDbContext } from "../../../db/context.ts";
import { type JobKeyRing, signEnvelope, verifyEnvelope } from "./signing.ts";

/**
 * Background jobs (T030, contracts/internal-interfaces.md §4, research R-12).
 * Tenant jobs take organization and actor from the creator's TenantContext (never from client input),
 * are signed, and are re-validated when executed. Rejections fail safe: no data is processed and the
 * job is not retried.
 */
export const Envelope = z.object({
  v: z.literal(1),
  name: z.string(),
  organizationId: z.string().nullable(),
  actor: z.object({ kind: z.enum(["user", "system"]), id: z.string() }).nullable(),
  /** 002 R2-03: active role of the creating user (signed). Optional: 001 envelopes have none. */
  activeRole: z.string().min(1).max(40).optional(),
  idempotencyKey: z.string().min(1).max(200),
  payload: z.unknown(),
  kid: z.string(),
  sig: z.string(),
});
export type Envelope = z.infer<typeof Envelope>;

export interface JobRunContext {
  organizationId: string | null;
  actor: { kind: "user" | "system"; id: string } | null;
  /** Signed active role of the creating user (002), or null for system jobs and legacy envelopes. */
  activeRole: string | null;
  trx: Transaction<DB>;
}

export interface JobDefinition<P> {
  name: string;
  tenantScoped: boolean;
  payload: z.ZodType<P>;
  /** System actors allowed to create this job without a user (allow-list). */
  systemActors?: readonly string[];
  /**
   * 002 R2-03: reject the job (`role_revoked`) when the actor no longer holds the signed `activeRole`.
   * Without it (001 jobs) the handler still runs, but with NO role in the database context (fail closed for
   * per-child RLS) and re-checks its own permission, as before (e.g. export → `not_allowed`).
   */
  requireActiveRole?: boolean;
  handler(ctx: JobRunContext, payload: P): Promise<void>;
}

const registry = new Map<string, JobDefinition<unknown>>();
export function registerJob<P>(def: JobDefinition<P>): void {
  registry.set(def.name, def as JobDefinition<unknown>);
}
export function registeredJobNames(): string[] {
  return [...registry.keys()];
}
export function resetJobRegistry(): void {
  registry.clear();
}

export interface JobQueue {
  send(name: string, data: Envelope, options: { singletonKey: string }): Promise<string | null>;
}

export async function enqueueTenantJob<P>(
  queue: JobQueue,
  ring: JobKeyRing,
  ctx: TenantContext,
  name: string,
  payload: P,
  opts: { idempotencyKey: string },
) {
  const def = registry.get(name);
  if (!def || !def.tenantScoped) throw new Error(`unknown tenant job ${name}`);
  def.payload.parse(payload);
  const fields = {
    name,
    organizationId: ctx.organizationId,
    actor: { kind: "user" as const, id: ctx.userId },
    activeRole: ctx.activeRole,
    idempotencyKey: opts.idempotencyKey,
    payload,
  };
  const envelope: Envelope = { v: 1, ...fields, ...signEnvelope(ring, fields) };
  const jobId = await queue.send(name, envelope, { singletonKey: opts.idempotencyKey });
  return { jobId, deduplicated: jobId === null };
}

/** Tenant job created by a system component (e.g. onboarding by a platform administrator who is not a member). */
export async function enqueueSystemTenantJob<P>(
  queue: JobQueue,
  ring: JobKeyRing,
  systemActor: string,
  organizationId: string,
  name: string,
  payload: P,
  opts: { idempotencyKey: string },
) {
  const def = registry.get(name);
  if (!def || !def.tenantScoped) throw new Error(`unknown tenant job ${name}`);
  if (!def.systemActors?.includes(systemActor)) throw new Error("system actor not allowed");
  def.payload.parse(payload);
  const fields = {
    name,
    organizationId,
    actor: { kind: "system" as const, id: systemActor },
    idempotencyKey: opts.idempotencyKey,
    payload,
  };
  const envelope: Envelope = { v: 1, ...fields, ...signEnvelope(ring, fields) };
  const jobId = await queue.send(name, envelope, { singletonKey: opts.idempotencyKey });
  return { jobId, deduplicated: jobId === null };
}

/** In-process queue for tests and local tools: collects envelopes; `drain` runs them through runJob. */
export function memoryJobQueue(): JobQueue & {
  sent: { name: string; data: Envelope }[];
  drain(deps: { db: Kysely<DB>; ring: JobKeyRing }): Promise<JobOutcome[]>;
} {
  const sent: { name: string; data: Envelope }[] = [];
  const keys = new Set<string>();
  return {
    sent,
    async send(name, data, options) {
      if (keys.has(options.singletonKey)) return null;
      keys.add(options.singletonKey);
      sent.push({ name, data });
      return `mem-${sent.length}`;
    },
    async drain(deps) {
      const out: JobOutcome[] = [];
      while (sent.length) {
        const job = sent.shift()!;
        keys.delete(job.data.idempotencyKey);
        out.push(await runJob(deps, job.data));
      }
      return out;
    },
  };
}

export async function enqueuePlatformJob<P>(
  queue: JobQueue,
  ring: JobKeyRing,
  systemActor: string,
  name: string,
  payload: P,
  opts: { idempotencyKey: string },
) {
  const def = registry.get(name);
  if (!def || def.tenantScoped) throw new Error(`unknown platform job ${name}`);
  if (!def.systemActors?.includes(systemActor)) throw new Error("system actor not allowed");
  def.payload.parse(payload);
  const fields = {
    name,
    organizationId: null,
    actor: { kind: "system" as const, id: systemActor },
    idempotencyKey: opts.idempotencyKey,
    payload,
  };
  const envelope: Envelope = { v: 1, ...fields, ...signEnvelope(ring, fields) };
  const jobId = await queue.send(name, envelope, { singletonKey: opts.idempotencyKey });
  return { jobId, deduplicated: jobId === null };
}

export type JobOutcome =
  | { status: "done" }
  | {
      status: "rejected";
      reason:
        | "unknown_job"
        | "malformed"
        | "bad_signature"
        | "missing_context"
        | "missing_actor"
        | "actor_not_allowed"
        | "org_inactive"
        | "actor_inactive"
        | "role_revoked"
        | "invalid_payload";
    };

/** Validates and runs one job with the app_job connection. Never throws for rejections (no retry). */
export async function runJob(deps: { db: Kysely<DB>; ring: JobKeyRing }, raw: unknown): Promise<JobOutcome> {
  const parsed = Envelope.safeParse(raw);
  if (!parsed.success) return { status: "rejected", reason: "malformed" };
  const env = parsed.data;
  const def = registry.get(env.name);
  if (!def) return { status: "rejected", reason: "unknown_job" };
  if (!verifyEnvelope(deps.ring, env, env.kid, env.sig))
    return { status: "rejected", reason: "bad_signature" };

  if (def.tenantScoped) {
    if (!env.organizationId) return { status: "rejected", reason: "missing_context" };
    if (!env.actor) return { status: "rejected", reason: "missing_actor" };
  } else if (env.organizationId !== null) {
    return { status: "rejected", reason: "missing_context" };
  }
  if (env.actor?.kind === "system" && !def.systemActors?.includes(env.actor.id))
    return { status: "rejected", reason: "actor_not_allowed" };
  const payload = def.payload.safeParse(env.payload);
  if (!payload.success) return { status: "rejected", reason: "invalid_payload" };

  const orgId = env.organizationId;
  const actorUserId = env.actor?.kind === "user" ? env.actor.id : null;
  let roleHeld = true;
  if (orgId) {
    const check = await withDbContext(deps.db, { organizationId: orgId, userId: null }, async (trx) => {
      const org = await trx
        .selectFrom("organizations")
        .select("status")
        .where("id", "=", orgId)
        .executeTakeFirst();
      if (!org || org.status !== "active") return "org_inactive" as const;
      if (actorUserId) {
        const m = await trx
          .selectFrom("memberships")
          .select(["id", "status"])
          .where("user_id", "=", actorUserId)
          .executeTakeFirst();
        if (!m || m.status !== "active") return "actor_inactive" as const;
        // 002 R2-03: the signed role must still be held, otherwise the job would act with powers the user lost.
        if (env.activeRole) {
          const role = await trx
            .selectFrom("role_assignments")
            .select("id")
            .where("membership_id", "=", m.id)
            .where("role", "=", env.activeRole as OrgRole)
            .where("revoked_at", "is", null)
            .executeTakeFirst();
          if (!role) {
            if (def.requireActiveRole) return "role_revoked" as const;
            roleHeld = false;
          }
        }
      }
      return null;
    });
    if (check) {
      if (check === "actor_inactive" || check === "role_revoked") {
        await recordAuditDetached(deps.db, {
          organizationId: orgId,
          actorType: "system",
          action: "job.rejected",
          targetType: "job",
          outcome: "denied",
          reason: `${env.name}:${check}`,
        });
      }
      return { status: "rejected", reason: check };
    }
  }
  const activeRole = actorUserId && env.activeRole && roleHeld ? env.activeRole : null;
  await withDbContext(
    deps.db,
    { organizationId: orgId, userId: actorUserId, activeRole: activeRole as OrgRole | null },
    (trx) => def.handler({ organizationId: orgId, actor: env.actor, activeRole, trx }, payload.data),
  );
  return { status: "done" };
}
