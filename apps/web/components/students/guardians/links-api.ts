"use client";

import {
  GuardianLink,
  LinkableParentsResponse,
  MyChildrenResponse,
  RelationshipStateResponse,
  type CreateGuardianLinkRequest,
  type EndRelationshipRequest,
  type RejectGuardianLinkRequest,
  type RestrictRelationshipRequest,
  type RevokeGuardianLinkRequest,
  type UpdateRelationshipRequest,
} from "@sea/contracts";
import type { z } from "zod";
import { api } from "@/lib/api/instance";

type In<T extends z.ZodType> = z.input<T>;

/**
 * US6 API client (Lane E, T119/T120 — contracts/api-v1.md §3): account links, relationship lifecycle and the parent's
 * "Con của tôi". Real API only; every response is validated with the packages/contracts schema.
 */
export type MyChildren = z.infer<typeof MyChildrenResponse>;
export type MyChild = MyChildren["items"][number];
export type LinkableParent = z.infer<typeof LinkableParentsResponse>["items"][number];
export type EvidenceTypeCode =
  "birth_certificate" | "guardianship_decision" | "guardian_id_document" | "other";

export const linksApi = {
  linkableParents: async (relationshipId: string) =>
    (
      await api.get(`/guardian-relationships/${relationshipId}/linkable-parents`, {
        schema: LinkableParentsResponse,
      })
    ).items,
  createLink: (relationshipId: string, body: In<typeof CreateGuardianLinkRequest>) =>
    api.post(`/guardian-relationships/${relationshipId}/account-links`, { body, schema: GuardianLink }),
  verifyLink: (linkId: string, body: { evidenceTypes: EvidenceTypeCode[]; note?: string }) =>
    api.post(`/guardian-account-links/${linkId}/verify`, { body, schema: GuardianLink }),
  rejectLink: (linkId: string, body: In<typeof RejectGuardianLinkRequest>) =>
    api.post(`/guardian-account-links/${linkId}/reject`, { body, schema: GuardianLink }),
  revokeLink: (linkId: string, body: In<typeof RevokeGuardianLinkRequest>) =>
    api.post(`/guardian-account-links/${linkId}/revoke`, { body, schema: GuardianLink }),
  restrict: (relationshipId: string, body: In<typeof RestrictRelationshipRequest>) =>
    api.post(`/guardian-relationships/${relationshipId}/restrict`, {
      body,
      schema: RelationshipStateResponse,
    }),
  /** PATCH with the read model's `version` (optimistic lock; a stale version → 409 version_conflict). */
  update: (relationshipId: string, body: In<typeof UpdateRelationshipRequest>) =>
    api.patch(`/guardian-relationships/${relationshipId}`, { body, schema: RelationshipStateResponse }),
  end: (relationshipId: string, body: In<typeof EndRelationshipRequest>) =>
    api.post(`/guardian-relationships/${relationshipId}/end`, { body, schema: RelationshipStateResponse }),
  myChildren: () => api.get("/me/children", { schema: MyChildrenResponse }),
};
