import {
  ConsentReviewDecisionRequest,
  CorrectPriorAssessmentRequest,
  CreatePriorAssessmentRequest,
  CreateProfileItemRequest,
  EndProfileItemRequest,
  EssentialSafetyRequest,
  ProfileItemsQuery,
  RevisionsQuery,
  SetSectionStateRequest,
  ShareFamilyPriorityRequest,
  TimelineQuery,
  UpdateDevelopmentDomainRequest,
  UpdateProfileItemRequest,
} from "@sea/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { assertStudentLevel } from "../access/assert.ts";
import { decideConsentReview, setEssentialSafety } from "../records/consent-review.ts";
import { getDevelopmentProfile, updateDevelopmentDomain } from "../records/development-profile.ts";
import {
  correctPriorAssessment,
  createPriorAssessment,
  listPriorAssessments,
  priorAssessmentStudent,
} from "../records/prior-assessments.ts";
import {
  createProfileItem,
  editableByManagerOrLead,
  endProfileItem,
  listProfileItems,
  setSectionState,
  shareFamilyPriority,
  updateProfileItem,
} from "../records/profile-items.ts";
import { listRevisions } from "../records/revisions.ts";
import { getSpecialistOverview } from "../records/specialist-overview.ts";
import { getTimelinePage } from "../timeline/timeline-view.ts";

/**
 * US5 + US8 routes (T110, T179, T181, T140; contracts/api-v1.md §6, §7). Same order as the other student routes: path
 * id → per-child visibility/level (404 + audit) → body validation, so a request about a child or an item out of scope
 * is a 404 whatever its body (route matrix). Only `:id` identifies a resource; `:domainCode` / `:sectionCode` are
 * catalogue codes checked by the services (unknown → 404).
 */
export type ProfileResource = "student" | "profile_item" | "prior_assessment";
type Res = (resource: ProfileResource) => { config: { resource: string } };
const Id = z.object({ id: z.uuid() });
const ZERO = "00000000-0000-0000-0000-000000000000";
const ctx = (req: FastifyRequest) => req.tenant!;
const meta = (req: FastifyRequest) => ({ ip: req.ip, requestId: req.id });
const idOf = (req: FastifyRequest) => {
  const r = Id.safeParse(req.params);
  return r.success ? r.data.id : ZERO;
};
const param = (req: FastifyRequest, name: string) =>
  String((req.params as Record<string, unknown>)[name] ?? "");

export function profileRoutes(r: FastifyInstance, deps: ServiceDeps, res: Res): void {
  // --- Development profile (9 domains) -------------------------------------------------------------------
  r.get("/api/v1/students/:id/development-profile", res("student"), async (req) =>
    getDevelopmentProfile(deps, ctx(req), idOf(req)),
  );
  r.put("/api/v1/students/:id/development-profile/:domainCode", res("student"), async (req) => {
    const id = idOf(req);
    await assertStudentLevel(deps.db, ctx(req), id, "S2");
    const body = UpdateDevelopmentDomainRequest.parse(req.body);
    return updateDevelopmentDomain(deps, ctx(req), id, param(req, "domainCode"), body, meta(req));
  });

  // --- Structured items + section states ------------------------------------------------------------------
  r.get("/api/v1/students/:id/profile-items", res("student"), async (req) =>
    listProfileItems(deps, ctx(req), idOf(req), ProfileItemsQuery.parse(req.query)),
  );
  r.post("/api/v1/students/:id/profile-items", res("student"), async (req, reply) => {
    const id = idOf(req);
    await assertStudentLevel(deps.db, ctx(req), id, "S2");
    const body = CreateProfileItemRequest.parse(req.body);
    return reply.code(201).send(await createProfileItem(deps, ctx(req), id, body, meta(req)));
  });
  r.patch("/api/v1/profile-items/:id", res("profile_item"), async (req) => {
    const id = idOf(req);
    await editableByManagerOrLead(deps, ctx(req), id);
    return updateProfileItem(deps, ctx(req), id, UpdateProfileItemRequest.parse(req.body), meta(req));
  });
  r.post("/api/v1/profile-items/:id/end", res("profile_item"), async (req) => {
    const id = idOf(req);
    await editableByManagerOrLead(deps, ctx(req), id);
    return endProfileItem(deps, ctx(req), id, EndProfileItemRequest.parse(req.body).version, meta(req));
  });
  r.post("/api/v1/profile-items/:id/share-with-teachers", res("profile_item"), async (req) => {
    const id = idOf(req);
    await editableByManagerOrLead(deps, ctx(req), id);
    return shareFamilyPriority(deps, ctx(req), id, ShareFamilyPriorityRequest.parse(req.body), meta(req));
  });
  r.post("/api/v1/profile-items/:id/essential-safety", res("profile_item"), async (req) => {
    const id = idOf(req);
    await editableByManagerOrLead(deps, ctx(req), id);
    return setEssentialSafety(deps, ctx(req), id, EssentialSafetyRequest.parse(req.body), meta(req));
  });
  r.post("/api/v1/profile-items/:id/consent-review", res("profile_item"), async (req) => {
    const id = idOf(req);
    await editableByManagerOrLead(deps, ctx(req), id);
    return decideConsentReview(deps, ctx(req), id, ConsentReviewDecisionRequest.parse(req.body), meta(req));
  });
  r.put("/api/v1/students/:id/profile-sections/:sectionCode", res("student"), async (req) => {
    const id = idOf(req);
    await assertStudentLevel(deps.db, ctx(req), id, "S2");
    const { state } = SetSectionStateRequest.parse(req.body);
    return setSectionState(deps, ctx(req), id, param(req, "sectionCode"), state, meta(req));
  });
  r.get("/api/v1/students/:id/revisions", res("student"), async (req) => {
    const id = idOf(req);
    await assertStudentLevel(deps.db, ctx(req), id, "S2");
    return listRevisions(deps, ctx(req), id, RevisionsQuery.parse(req.query));
  });

  // --- Prior educational assessments (FR-038a) -------------------------------------------------------------
  r.get("/api/v1/students/:id/prior-assessments", res("student"), async (req) =>
    listPriorAssessments(deps, ctx(req), idOf(req)),
  );
  r.post("/api/v1/students/:id/prior-assessments", res("student"), async (req, reply) => {
    const id = idOf(req);
    await assertStudentLevel(deps.db, ctx(req), id, "S2");
    const body = CreatePriorAssessmentRequest.parse(req.body);
    return reply.code(201).send(await createPriorAssessment(deps, ctx(req), id, body, meta(req)));
  });
  r.post("/api/v1/prior-assessments/:id/corrections", res("prior_assessment"), async (req, reply) => {
    const id = idOf(req);
    const studentId = await priorAssessmentStudent(deps, ctx(req), id);
    await assertStudentLevel(deps.db, ctx(req), studentId, "S2");
    const body = CorrectPriorAssessmentRequest.parse(req.body);
    return reply.code(201).send(await correctPriorAssessment(deps, ctx(req), id, body, meta(req)));
  });

  // --- Specialist overview (FR-083b) + timeline (FR-045 → FR-049) -------------------------------------------
  r.get("/api/v1/students/:id/specialist-overview", res("student"), async (req) =>
    getSpecialistOverview(deps, ctx(req), idOf(req)),
  );
  r.get("/api/v1/students/:id/timeline", res("student"), async (req) => {
    const id = idOf(req);
    const q = { data: TimelineQuery.parse(req.query) };
    return getTimelinePage(deps, ctx(req), id, {
      ...(q.data.types ? { types: q.data.types } : {}),
      ...(q.data.from ? { from: q.data.from } : {}),
      ...(q.data.to ? { to: q.data.to } : {}),
      ...(q.data.domainCode ? { domainCode: q.data.domainCode } : {}),
      ...(q.data.cursor ? { cursor: q.data.cursor } : {}),
      ...(q.data.limit ? { limit: q.data.limit } : {}),
    });
  });
}
