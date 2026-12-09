import { z } from "zod";
import { EvidenceType } from "../consent/us3.ts";
import { AccessLevel } from "./common.ts";
import { RelationType } from "./students.ts";

/**
 * US6 (Lane E, T118) — guardian relationship lifecycle and parent account links (contracts/api-v1.md §3,
 * FR-013, FR-026 → FR-030). Evidence is a TYPE code only, never a document number or copy (FR-027).
 */
const Text = (max: number) => z.string().trim().max(max);

export const GuardianLinkStatus = z.enum(["pending", "verified", "rejected", "revoked"]);

/** Reasons a person may give when restricting a relationship (FR-013; minimal, no case details). */
export const RestrictReasonCode = z.enum(["court_order", "guardian_request", "safety_concern", "other"]);
export const RestrictRelationshipRequest = z
  .object({ reasonCode: RestrictReasonCode, note: Text(200).min(1).optional() })
  .strict();

export const EndRelationshipReasonCode = z.enum([
  "guardianship_changed",
  "guardian_request",
  "recorded_by_mistake",
  "other",
]);
export const EndRelationshipRequest = z
  .object({ endsOn: z.iso.date(), reasonCode: EndRelationshipReasonCode })
  .strict();

/** PATCH /guardian-relationships/{rid}: changing the relation type or consent authority voids the verification. */
export const UpdateRelationshipRequest = z
  .object({
    relationType: RelationType.optional(),
    hasConsentAuthority: z.boolean().optional(),
    mayBeContacted: z.boolean().optional(),
    isPrimaryContact: z.boolean().optional(),
    version: z.number().int().min(1),
  })
  .strict();

export const RelationshipStateResponse = z.object({
  relationshipId: z.uuid(),
  status: z.enum(["active", "restricted", "ended"]),
  verificationStatus: z.enum(["unverified", "verified"]),
  version: z.number().int(),
  /** Account links revoked or sent back to "pending" by this change. */
  affectedLinks: z.number().int(),
});

/**
 * GET /guardian-relationships/{rid}/history (T197, FR-011a): change type, who and when — never values, notes or
 * reasons. `account_link` covers every parent-account link change of the relationship.
 */
export const RelationshipChange = z.enum([
  "created",
  "updated",
  "verified",
  "unverified",
  "restricted",
  "ended",
  "account_link",
]);
export const RelationshipHistoryItem = z.object({
  id: z.uuid(),
  occurredAt: z.iso.datetime(),
  change: RelationshipChange,
  actorName: z.string().nullable(),
});
export const RelationshipHistoryResponse = z.object({ items: z.array(RelationshipHistoryItem) });

export const CreateGuardianLinkRequest = z.object({ membershipId: z.uuid() }).strict();
export const VerifyGuardianLinkRequest = z
  .object({
    /** Used only when the relationship itself is still unverified (FR-027a: both in one operation). */
    method: z
      .enum(["V1_IN_PERSON_ORIGINALS", "V2_PRIOR_ENROLLMENT_RECORDS"])
      .default("V1_IN_PERSON_ORIGINALS"),
    evidenceTypes: z.array(EvidenceType).min(1).max(4),
    note: Text(300).min(1).optional(),
  })
  .strict();
export const RejectGuardianLinkReasonCode = z.enum([
  "identity_not_confirmed",
  "not_this_guardian",
  "duplicate_request",
  "other",
]);
export const RejectGuardianLinkRequest = z
  .object({ reasonCode: RejectGuardianLinkReasonCode, note: Text(300).min(1).optional() })
  .strict();
export const RevokeGuardianLinkReasonCode = z.enum(["guardian_request", "account_deactivated", "manual"]);
export const RevokeGuardianLinkRequest = z
  .object({ reasonCode: RevokeGuardianLinkReasonCode, note: Text(300).min(1).optional() })
  .strict();

export const GuardianLink = z.object({
  id: z.uuid(),
  relationshipId: z.uuid(),
  membershipId: z.uuid(),
  accountName: z.string(),
  status: GuardianLinkStatus,
  verifiedAt: z.iso.datetime().optional(),
  revokeReasonCode: z.string().optional(),
  createdAt: z.iso.datetime(),
});

/** Members holding the parent role in the organization, candidates for a link (no contact data). */
export const LinkableParent = z.object({ membershipId: z.uuid(), displayName: z.string() });
export const LinkableParentsResponse = z.object({ items: z.array(LinkableParent) });

/** GET /me/children (FR-029): the minimal "Con của tôi" page of VERIFIED links only. */
export const ConsentStateCode = z.enum(["granted", "refused", "withdrawn", "conflict", "none"]);
export const MyChild = z.object({
  studentId: z.uuid(),
  displayName: z.string(),
  preferredName: z.string().optional(),
  branchName: z.string(),
  status: z.enum(["intake", "active", "paused"]),
  assignees: z.array(z.object({ displayName: z.string(), careRole: z.string() })),
  consentStates: z.record(z.string(), ConsentStateCode),
  isSynthetic: z.boolean(),
  level: AccessLevel,
});
export const MyChildrenResponse = z.object({
  items: z.array(MyChild),
  /** Links still waiting for the center ("Đang chờ trung tâm xác minh"); no child data for them. */
  pendingLinks: z.number().int(),
});
