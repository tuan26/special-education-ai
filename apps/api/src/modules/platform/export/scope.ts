import type { OrgRole } from "@sea/contracts";
import type { Transaction } from "kysely";
import type { DB } from "../../../db/types.ts";
import { AppError, NotFoundError } from "../../../shared/errors.ts";
import type { AuditEventInput } from "../../audit/index.ts";
import { branchFilter, can, type Action, type TenantContext } from "../../authz/index.ts";

/**
 * Export scope stamp and the ONE re-check used at the 4 stages of every export (002 T193, FR-065a, founder D-39):
 * on request, inside the job, when issuing the download link, at actual download (file read). 001 exports
 * (org_admin, audit_events) and 002 exports (student lists, per-branch, pseudonymized, single-child bundle) all go
 * through it. When the requester's CURRENT permission/scope no longer covers the stamp — role lost or switched, a
 * branch of the scope ended, the branch filter left the scope, a child moved out of scope, consent withdrawn so a
 * level used for the content is no longer granted — the export is refused with 409 `export_scope_changed`
 * ("Quyền đã thay đổi — hãy tạo lại bản xuất") and audited (`export.scope_changed`); the file is never trimmed.
 */
export type ExportStage = "request" | "job" | "link" | "download";

export interface ExportSubject {
  /** Child ID. */
  id: string;
  /** Levels whose data went into the file for that child (encode the consent basis: S2/S2F ← M1, S3M/S3 ← M2). */
  levels: string[];
}

export interface ScopeStamp {
  v: 1;
  requestedBy: string;
  role: OrgRole | null;
  /** Scope of the role for the export action at request time: org-wide, or the branch IDs it covered. */
  scope: "org" | string[];
  /** Branch filter of a per-branch export (POST /exports `branchId`). */
  branchId?: string;
  exportKey: string;
  /** Children in the file and the levels used for each (added once by the job; student exports only). */
  subjects?: ExportSubject[];
}

/** Hook of the exporter owning the data: are these children still covered with these levels for `ctx` now? */
export type SubjectsCheck = (
  trx: Transaction<DB>,
  ctx: TenantContext,
  stamp: ScopeStamp,
) => Promise<boolean>;

export const SCOPE_CHANGED_TITLE = "Quyền đã thay đổi — hãy tạo lại bản xuất";

/** 409 carrying the audit event the caller writes OUTSIDE the refused transaction (it would roll back). */
export class ExportScopeChangedError extends AppError {
  readonly audited = true;
  constructor(readonly auditEvent: AuditEventInput) {
    super(409, "export_scope_changed", SCOPE_CHANGED_TITLE);
  }
}

/**
 * Stamp at request time. The scope kept is what the content depends on: org-wide for an org-wide requester; otherwise
 * the branch filter (per-branch export), the child's branch (`narrowTo`, single-child bundle) or every branch of the
 * role (whole-scope export) — so losing an unrelated branch does not refuse a per-branch or single-child export.
 */
export function buildScopeStamp(
  ctx: TenantContext,
  exportKey: string,
  action: Action,
  opts: { branchId?: string | undefined; narrowTo?: string | undefined } = {},
): ScopeStamp {
  const only = branchFilter(ctx, action);
  const narrow = opts.branchId ?? opts.narrowTo;
  return {
    v: 1,
    requestedBy: ctx.userId,
    role: ctx.activeRole ?? null,
    scope: only === null ? "org" : narrow ? [narrow] : [...only].sort(),
    ...(opts.branchId ? { branchId: opts.branchId } : {}),
    exportKey,
  };
}

export function parseStamp(raw: unknown): ScopeStamp | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Partial<ScopeStamp>;
  if (s.v !== 1 || typeof s.requestedBy !== "string" || typeof s.exportKey !== "string") return null;
  if (s.scope !== "org" && !Array.isArray(s.scope)) return null;
  return s as ScopeStamp;
}

/** Why the stamp is no longer covered, or null when it still is. Pure part (unit-tested). */
export function scopeChangeReason(
  ctx: TenantContext,
  stamp: ScopeStamp,
  action: Action | undefined,
  exportKey: string,
): string | null {
  if (!action || stamp.exportKey !== exportKey) return "export_key";
  if ((stamp.role ?? null) !== (ctx.activeRole ?? null)) return "role_switched";
  if (ctx.scopes.length === 0 || !can(ctx, action).allowed) return "role_lost";
  if (stamp.branchId && !can(ctx, action, { branchId: stamp.branchId }).allowed) return "branch_out_of_scope";
  const only = branchFilter(ctx, action);
  if (stamp.scope === "org") {
    if (only !== null) return "scope_narrowed";
  } else if (only !== null) {
    const now = new Set(only);
    if (stamp.scope.some((b) => !now.has(b))) return "scope_narrowed";
  }
  return null;
}

export interface ExportRowForCheck {
  id: string;
  requested_by: string;
  export_key: string;
  scope_stamp: unknown;
}

/**
 * The shared check. `trx` must carry the requester's active role (per-child levels). Not the requester → 404 (another
 * person's export is indistinguishable from a missing one). Stamp missing/invalid or not covered → ExportScopeChangedError.
 */
export async function assertExportStillAllowed(
  trx: Transaction<DB>,
  ctx: TenantContext,
  exp: ExportRowForCheck,
  stage: ExportStage,
  hooks: { action: Action | undefined; subjects?: SubjectsCheck | undefined },
  meta: { ip?: string | undefined; requestId: string },
): Promise<void> {
  if (exp.requested_by !== ctx.userId) throw NotFoundError();
  const stamp = parseStamp(exp.scope_stamp);
  let reason: string | null = stamp ? null : "no_stamp";
  if (stamp && stamp.requestedBy !== ctx.userId) reason = "requester";
  if (!reason && stamp) reason = scopeChangeReason(ctx, stamp, hooks.action, exp.export_key);
  if (!reason && stamp && hooks.subjects && !(await hooks.subjects(trx, ctx, stamp))) reason = "subjects";
  if (!reason) return;
  throw new ExportScopeChangedError({
    organizationId: ctx.organizationId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "export.scope_changed",
    outcome: "denied",
    targetType: "export",
    targetId: exp.id,
    reason: `${stage}:${reason}`,
    ...(meta.ip ? { ipAddress: meta.ip } : {}),
    requestId: meta.requestId,
  });
}
