import { RelationType } from "@sea/contracts";
import { sql } from "kysely";
import { z } from "zod";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import type { TenantContext } from "../../authz/index.ts";
import { assertCan, inStudentTx } from "./tx.ts";

/**
 * Server drafts of the creation flow (T050, FR-082a). Not a record: only the creator sees it (RLS
 * `created_by = app_current_user()` + service filter), no student code is allocated, and it expires 7 days after the
 * last change (DB trigger) — purged by the `students.purge_drafts` job (jobs.ts). Payload = S0–S1 fields of the
 * creation flow + the guardian step only (data-model §2.1); values are kept as typed, unvalidated except for shape.
 */
type Deps = Pick<ServiceDeps, "db">;

const Payload = z
  .object({
    fullName: z.string().max(120),
    dateOfBirth: z.string().max(10),
    dobPrecision: z.enum(["day", "month"]),
    branchId: z.uuid(),
    startsOn: z.string().max(10),
    preferredName: z.string().max(60),
    gender: z.enum(["female", "male", "other", "unspecified"]),
    homeLanguage: z.string().max(60),
    groupLabel: z.string().max(60),
    adminNote: z.string().max(1000),
    guardian: z
      .object({
        fullName: z.string().max(120),
        phone: z.string().max(20),
        relationType: RelationType,
        guardianId: z.uuid(),
      })
      .partial()
      .strict(),
  })
  .partial()
  .strict();

function parsePayload(payload: unknown) {
  const r = Payload.safeParse(payload);
  if (!r.success)
    throw ValidationError(
      r.error.issues.map((i) => ({ path: ["payload", ...i.path].join("."), message: i.message })),
    );
  return r.data;
}

type DraftRow = { id: string; payload: unknown; updated_at: Date; expires_at: Date };
const view = (r: DraftRow) => ({
  id: r.id,
  payload: (typeof r.payload === "string" ? JSON.parse(r.payload) : r.payload) as Record<string, unknown>,
  updatedAt: new Date(r.updated_at).toISOString(),
  expiresAt: new Date(r.expires_at).toISOString(),
});

export async function listDrafts(deps: Deps, ctx: TenantContext) {
  assertCan(ctx, "student.draft.manage", { ownerUserId: ctx.userId });
  return inStudentTx(deps, ctx, async (trx) => {
    const rows = await trx
      .selectFrom("student_profile_drafts")
      .select(["id", "payload", "updated_at", "expires_at"])
      .where("created_by", "=", ctx.userId)
      // FR-082a / FR-086a: a draft past its expiry (database clock) is gone even before the daily purge runs.
      .where(sql<boolean>`expires_at > now()`)
      .orderBy("updated_at", "desc")
      .execute();
    return { items: rows.map(view) };
  });
}

export async function createDraft(deps: Deps, ctx: TenantContext, payload: unknown) {
  assertCan(ctx, "student.draft.manage", { ownerUserId: ctx.userId });
  const data = parsePayload(payload);
  const id = newId();
  return inStudentTx(deps, ctx, async (trx) => {
    const row = await trx
      .insertInto("student_profile_drafts")
      .values({
        id,
        organization_id: ctx.organizationId,
        created_by: ctx.userId,
        payload: JSON.stringify(data),
      })
      .returning(["id", "payload", "updated_at", "expires_at"])
      .executeTakeFirstOrThrow();
    return view(row);
  });
}

export async function updateDraft(deps: Deps, ctx: TenantContext, id: string, payload: () => unknown) {
  assertCan(ctx, "student.draft.manage", { ownerUserId: ctx.userId });
  return inStudentTx(deps, ctx, async (trx) => {
    const own = await trx
      .selectFrom("student_profile_drafts")
      .select("id")
      .where("id", "=", id)
      .where("created_by", "=", ctx.userId)
      .where(sql<boolean>`expires_at > now()`)
      .forUpdate()
      .executeTakeFirst();
    if (!own) throw NotFoundError();
    const data = parsePayload(payload());
    const row = await trx
      .updateTable("student_profile_drafts")
      .set({ payload: JSON.stringify(data) })
      .where("id", "=", id)
      .where("created_by", "=", ctx.userId)
      .returning(["id", "payload", "updated_at", "expires_at"])
      .executeTakeFirstOrThrow();
    return view(row);
  });
}

export async function deleteDraft(deps: Deps, ctx: TenantContext, id: string) {
  assertCan(ctx, "student.draft.manage", { ownerUserId: ctx.userId });
  await inStudentTx(deps, ctx, async (trx) => {
    const r = await trx
      .deleteFrom("student_profile_drafts")
      .where("id", "=", id)
      .where("created_by", "=", ctx.userId)
      .executeTakeFirst();
    if (Number(r.numDeletedRows) !== 1) throw NotFoundError();
  });
}
