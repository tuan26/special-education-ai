import {
  CreateGuardianLinkRequest,
  EndRelationshipRequest,
  RejectGuardianLinkRequest,
  RestrictRelationshipRequest,
  RevokeGuardianLinkRequest,
  UpdateRelationshipRequest,
  VerifyGuardianLinkRequest,
} from "@sea/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { getMyChildren } from "./links-recipients.ts";
import { endRelationship, restrictRelationship, updateRelationship } from "./links-relationship.ts";
import { getRelationshipHistory } from "./relationship-history.ts";
import {
  assertLinkReachable,
  assertRelationshipReachable,
  createAccountLink,
  listLinkableParents,
  rejectAccountLink,
  revokeAccountLink,
  verifyAccountLink,
} from "./links.ts";

/**
 * US6 routes (T118, contracts/api-v1.md §3). Body validation runs inside the services' order: the relationship/link is
 * resolved under RLS first, so another organization's id is a 404 whatever the body (route matrix, SC-003).
 */
type Res = (resource: "relationship" | "guardian_link" | "student") => { config: { resource: string } };
const Id = z.object({ id: z.uuid() });
const ctx = (req: FastifyRequest) => req.tenant!;
const meta = (req: FastifyRequest) => ({ ip: req.ip, requestId: req.id });
const idOf = (req: FastifyRequest) => {
  const r = Id.safeParse(req.params);
  return r.success ? r.data.id : "00000000-0000-0000-0000-000000000000";
};

export function guardianLinksRoutes(r: FastifyInstance, deps: ServiceDeps, res: Res): void {
  r.patch("/api/v1/guardian-relationships/:id", res("relationship"), async (req) => {
    await assertRelationshipReachable(deps, ctx(req), idOf(req), "guardian.manage");
    return updateRelationship(
      deps,
      ctx(req),
      idOf(req),
      UpdateRelationshipRequest.parse(req.body),
      meta(req),
    );
  });
  r.post("/api/v1/guardian-relationships/:id/restrict", res("relationship"), async (req) => {
    await assertRelationshipReachable(deps, ctx(req), idOf(req), "guardian.manage");
    return restrictRelationship(
      deps,
      ctx(req),
      idOf(req),
      RestrictRelationshipRequest.parse(req.body),
      meta(req),
    );
  });
  r.post("/api/v1/guardian-relationships/:id/end", res("relationship"), async (req) => {
    await assertRelationshipReachable(deps, ctx(req), idOf(req), "guardian.manage");
    return endRelationship(deps, ctx(req), idOf(req), EndRelationshipRequest.parse(req.body), meta(req));
  });
  // T197 (FR-011a): change type, actor and time only.
  r.get("/api/v1/guardian-relationships/:id/history", res("relationship"), async (req) => {
    await assertRelationshipReachable(deps, ctx(req), idOf(req), "guardian.manage");
    return getRelationshipHistory(deps, ctx(req), idOf(req));
  });
  r.get("/api/v1/guardian-relationships/:id/linkable-parents", res("relationship"), async (req) =>
    listLinkableParents(deps, ctx(req), idOf(req)),
  );
  r.post("/api/v1/guardian-relationships/:id/account-links", res("relationship"), async (req, reply) => {
    await assertRelationshipReachable(deps, ctx(req), idOf(req), "guardian_link.create");
    return reply
      .code(201)
      .send(
        await createAccountLink(
          deps,
          ctx(req),
          idOf(req),
          CreateGuardianLinkRequest.parse(req.body),
          meta(req),
        ),
      );
  });
  r.post("/api/v1/guardian-account-links/:id/verify", res("guardian_link"), async (req) => {
    await assertLinkReachable(deps, ctx(req), idOf(req));
    return verifyAccountLink(deps, ctx(req), idOf(req), VerifyGuardianLinkRequest.parse(req.body), meta(req));
  });
  r.post("/api/v1/guardian-account-links/:id/reject", res("guardian_link"), async (req) => {
    await assertLinkReachable(deps, ctx(req), idOf(req));
    return rejectAccountLink(deps, ctx(req), idOf(req), RejectGuardianLinkRequest.parse(req.body), meta(req));
  });
  r.post("/api/v1/guardian-account-links/:id/revoke", res("guardian_link"), async (req) => {
    await assertLinkReachable(deps, ctx(req), idOf(req));
    return revokeAccountLink(deps, ctx(req), idOf(req), RevokeGuardianLinkRequest.parse(req.body), meta(req));
  });
  r.get("/api/v1/me/children", res("student"), async (req) => getMyChildren(deps, ctx(req)));
}
