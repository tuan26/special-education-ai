import { type Kysely, sql, type Transaction } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import type { DB } from "../../../db/types.ts";
import { NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import { getTimelineEventType, type TimelineSensitivity } from "./registry.ts";

/**
 * Append and query (T033, FR-045, FR-048, FR-049).
 * - appendTimelineEvent runs in the caller's transaction (same transaction as the change it records); rows are
 *   append-only (trigger `append_only_guard`), sensitivity comes from the registry, never from the caller.
 * - queryTimeline returns only events whose sensitivity is among the viewer's levels for the child — checked in
 *   the service AND by RLS (`timeline_events.child_read`); hidden events are not counted or hinted at.
 */
export interface TimelineEventInput {
  type: string;
  studentId: string;
  occurredOn: string;
  source: string;
  refType: string;
  refId: string;
  domainCode?: string;
  params?: Record<string, string | number>;
}

export interface TimelineEventView {
  id: string;
  type: string;
  ownerFeature: string;
  occurredOn: string;
  recordedAt: Date;
  source: string;
  summaryKey: string;
  params: Record<string, string | number>;
  refType: string | null;
  refId: string | null;
  domainCode: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALUE_RE = /^[A-Za-z0-9_:.-]{1,64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIMELINE_LEVELS: readonly TimelineSensitivity[] = ["S0", "S1", "S2", "S2F", "S3M"];

export async function appendTimelineEvent(
  trx: Transaction<DB>,
  ctx: Pick<TenantContext, "organizationId" | "userId">,
  e: TimelineEventInput,
): Promise<void> {
  const def = getTimelineEventType(e.type);
  if (!def) throw new Error(`timeline type not registered: ${e.type}`);
  if (!DATE_RE.test(e.occurredOn)) throw new Error("invalid occurredOn");
  if (!UUID_RE.test(e.studentId) || !UUID_RE.test(e.refId)) throw new Error("invalid timeline reference");
  const params = e.params ?? {};
  for (const [k, v] of Object.entries(params)) {
    if (!def.allowedParams.includes(k)) throw new Error(`timeline parameter not allowed for ${e.type}: ${k}`);
    if (typeof v === "number" ? !Number.isFinite(v) : !VALUE_RE.test(v))
      throw new Error(`timeline parameter must be a code or number: ${k}`);
  }
  // No RETURNING: an S3M writer may not read back other rows; RLS INSERT checks the level as well.
  await trx
    .insertInto("timeline_events")
    .values({
      id: newId(),
      organization_id: ctx.organizationId,
      student_id: e.studentId,
      event_type: def.type,
      owner_feature: def.ownerFeature,
      occurred_on: e.occurredOn,
      sensitivity: def.sensitivity,
      source_code: e.source,
      actor_user_id: ctx.userId,
      summary_key: def.summaryKey,
      summary_params: JSON.stringify(params),
      ref_type: e.refType,
      ref_id: e.refId,
      domain_code: e.domainCode ?? null,
    })
    .execute();
}

export interface TimelineFilter {
  types?: string[];
  from?: string;
  to?: string;
  domainCode?: string;
  cursor?: string;
  limit?: number;
}

const encodeCursor = (occurredOn: string, id: string) =>
  Buffer.from(`${occurredOn}|${id}`).toString("base64url");
function decodeCursor(c: string): { occurredOn: string; id: string } {
  const [occurredOn, id] = Buffer.from(c, "base64url").toString("utf8").split("|");
  if (!occurredOn || !id || !DATE_RE.test(occurredOn) || !UUID_RE.test(id))
    throw ValidationError([{ path: "cursor", message: "Không hợp lệ" }]);
  return { occurredOn, id };
}
const toDateString = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d));

export async function queryTimeline(
  deps: { db: Kysely<DB> },
  ctx: TenantContext,
  studentId: string,
  f: TimelineFilter,
): Promise<{ items: TimelineEventView[]; nextCursor: string | null }> {
  if (!UUID_RE.test(studentId) || !can(ctx, "timeline.read").allowed) throw NotFoundError();
  for (const d of [f.from, f.to])
    if (d && !DATE_RE.test(d)) throw ValidationError([{ path: "date", message: "Không hợp lệ" }]);
  const limit = Math.min(Math.max(f.limit ?? 50, 1), 100);
  const cursor = f.cursor ? decodeCursor(f.cursor) : null;
  return withDbContext(
    deps.db,
    { organizationId: ctx.organizationId, userId: ctx.userId, activeRole: ctx.activeRole },
    async (trx) => {
      // Levels from the database function (same rules as computeStudentLevels, T010 parity).
      // TODO(T028): switch to students/access getStudentLevels once lane B1's interface is final.
      const { rows } = await sql<{
        levels: string[] | null;
      }>`select app_student_levels(${studentId}::uuid) as levels`.execute(trx);
      const levels = (rows[0]?.levels ?? []).filter((l): l is TimelineSensitivity =>
        (TIMELINE_LEVELS as readonly string[]).includes(l),
      );
      if (levels.length === 0) throw NotFoundError();
      let q = trx
        .selectFrom("timeline_events")
        .select([
          "id",
          "event_type",
          "owner_feature",
          "occurred_on",
          "recorded_at",
          "source_code",
          "summary_key",
          "summary_params",
          "ref_type",
          "ref_id",
          "domain_code",
        ])
        .where("student_id", "=", studentId)
        .where("sensitivity", "in", levels)
        .orderBy("occurred_on", "desc")
        .orderBy("id", "desc")
        .limit(limit + 1);
      if (f.types?.length) q = q.where("event_type", "in", f.types);
      if (f.from) q = q.where("occurred_on", ">=", f.from);
      if (f.to) q = q.where("occurred_on", "<=", f.to);
      if (f.domainCode) q = q.where("domain_code", "=", f.domainCode);
      if (cursor)
        q = q.where((eb) =>
          eb.or([
            eb("occurred_on", "<", cursor.occurredOn),
            eb.and([eb("occurred_on", "=", cursor.occurredOn), eb("id", "<", cursor.id)]),
          ]),
        );
      const found = await q.execute();
      const page = found.slice(0, limit);
      const last = page[page.length - 1];
      return {
        items: page.map((r) => ({
          id: r.id,
          type: r.event_type,
          ownerFeature: r.owner_feature,
          occurredOn: toDateString(r.occurred_on),
          recordedAt: r.recorded_at,
          source: r.source_code,
          summaryKey: r.summary_key,
          params: (typeof r.summary_params === "string"
            ? JSON.parse(r.summary_params)
            : r.summary_params) as Record<string, string | number>,
          refType: r.ref_type,
          refId: r.ref_id,
          domainCode: r.domain_code,
        })),
        nextCursor:
          found.length > limit && last ? encodeCursor(toDateString(last.occurred_on), last.id) : null,
      };
    },
  );
}
