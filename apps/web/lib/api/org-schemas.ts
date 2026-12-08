import { OrgRole } from "@sea/contracts";
import { z } from "zod";

/** Response schemas for organization management (contracts/api-v1.md §3–§5). Dates arrive as ISO strings. */

export const Org = z.object({
  id: z.string(),
  displayName: z.string(),
  contactEmail: z.string().nullable(),
  contactPhone: z.string().nullable(),
  address: z.string().nullable(),
  timezone: z.string(),
  logoFileId: z.string().nullable(),
  status: z.string(),
  version: z.number(),
  isSynthetic: z.boolean(),
  activeOwnerCount: z.number(),
  singleOwnerWarning: z.boolean(),
});
export type Org = z.infer<typeof Org>;

export const ModuleList = z.array(z.object({ moduleKey: z.string(), enabled: z.boolean() }));

export const Branch = z.object({
  id: z.string(),
  /** Branch code (002 T191/T192, FR-078a), e.g. CN001. */
  code: z.string(),
  name: z.string(),
  address: z.string().nullable(),
  phone: z.string().nullable(),
  status: z.enum(["active", "inactive"]),
  version: z.number(),
  createdAt: z.string(),
  managers: z.array(z.object({ userId: z.string(), displayName: z.string() })),
});
export type Branch = z.infer<typeof Branch>;
export const BranchList = z.object({ items: z.array(Branch) });

export const MemberRole = z.object({
  assignmentId: z.string(),
  role: OrgRole,
  branchId: z.string().nullable(),
  branchName: z.string().nullable(),
});
export const Member = z.object({
  id: z.string(),
  userId: z.string(),
  displayName: z.string(),
  email: z.string().nullable(),
  username: z.string().nullable(),
  status: z.enum(["invited", "active", "deactivated"]),
  activatedAt: z.string().nullable(),
  roles: z.array(MemberRole),
  pendingActivation: z.object({ expiresAt: z.string() }).nullable().optional(),
});
export type Member = z.infer<typeof Member>;
export const MemberPage = z.object({ items: z.array(Member), nextCursor: z.string().nullable() });

export const Invitation = z.object({
  id: z.string(),
  kind: z.enum(["email_invite", "username_activation"]),
  email: z.string().nullable(),
  username: z.string().nullable(),
  displayName: z.string().nullable(),
  roles: z.array(z.object({ role: OrgRole, branchId: z.string().nullable() })),
  expiresAt: z.string(),
  expired: z.boolean(),
  createdAt: z.string(),
});
export type Invitation = z.infer<typeof Invitation>;
export const InvitationList = z.object({ items: z.array(Invitation) });

export const InviteResult = z.object({ id: z.string(), expiresAt: z.string() });
export const ResendResult = z.object({
  id: z.string(),
  expiresAt: z.string(),
  username: z.string().nullable().optional(),
  activationCode: z.string().nullable().optional(),
});
export const UsernameAccountResult = z.object({
  memberId: z.string(),
  username: z.string(),
  activationCode: z.string(),
  recoveryCodes: z.array(z.string()),
  expiresAt: z.string(),
});
export const RecoveryRequestResult = z.object({ resetCode: z.string(), expiresAt: z.string() });
export const ReplaceResult = z.object({
  replacementId: z.string(),
  newMembershipId: z.string().nullable(),
  username: z.string().nullable(),
  activationCode: z.string().nullable(),
  recoveryCodes: z.array(z.string()).nullable(),
  expiresAt: z.string().nullable(),
});

export const AuditEvent = z.object({
  id: z.string(),
  seq: z.number(),
  createdAt: z.string(),
  actorType: z.string(),
  actorUserId: z.string().nullable(),
  actorName: z.string().nullable(),
  action: z.string(),
  targetType: z.string().nullable(),
  targetId: z.string().nullable(),
  outcome: z.string(),
  branchId: z.string().nullable(),
  branchName: z.string().nullable(),
  reason: z.string().nullable(),
  before: z.unknown().nullable(),
  after: z.unknown().nullable(),
  ipAddress: z.string().nullable(),
  requestId: z.string().nullable(),
});
export type AuditEvent = z.infer<typeof AuditEvent>;
export const AuditPage = z.object({ items: z.array(AuditEvent), nextCursor: z.string().nullable() });

export const ExportJob = z.object({
  id: z.string(),
  // 002 adds student list keys and the per-child bundle (format "zip"); unknown keys must not break the list.
  exportKey: z.string(),
  format: z.string(),
  status: z.enum(["queued", "running", "ready", "failed", "expired"]),
  /** 002 T193: reason of a failed export (e.g. export_scope_changed, FR-065a). */
  errorCode: z.string().nullable().optional(),
  createdAt: z.string(),
  expiresAt: z.string().nullable(),
});
export type ExportJob = z.infer<typeof ExportJob>;
export const ExportList = z.object({ items: z.array(ExportJob) });
