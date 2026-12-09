import {
  AddAssignmentRequest,
  AddGuardianRequest,
  AssignableMembersQuery,
  EndAssignmentRequest,
  ChangeStatusRequest,
  CreateStudentRequest,
  DeleteStudentRequest,
  GuardianLookupRequest,
  MergePreviewRequest,
  MergeStudentRequest,
  StudentDraftRequest,
  StudentSearchRequest,
  UpdateStudentRequest,
  UpdateStudentSettingsRequest,
  StudentAccessQuery,
} from "@sea/contracts";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { toProblem } from "../../../shared/errors.ts";
import { assertStudentLevel } from "../access/assert.ts";
import {
  addAssignment,
  endAssignment,
  listAssignableMembers,
  listAssignments,
  listMyAssignedStudents,
} from "../core/assignment-service.ts";
import { createDraft, deleteDraft, listDrafts, updateDraft } from "../core/drafts.ts";
import { PossibleDuplicateError } from "../core/duplicates.ts";
import { deleteMistakenStudent, mergeStudents, previewMerge } from "../core/merge.ts";
import { assertCan } from "../core/tx.ts";
import { requireRecentAuth } from "../../identity/index.ts";
import { getStudentSettings, updateStudentSettings } from "../core/settings.ts";
import { getMyStudentAccess } from "../core/student-access.ts";
import { getTeacherCard } from "../core/teacher-card.ts";
import {
  changeStatus,
  createStudent,
  getStudentDetail,
  listEnrollments,
  searchStudents,
  updateStudent,
} from "../core/student-service.ts";
import { addGuardianToStudent, listGuardians, lookupGuardians } from "../guardians/guardian-service.ts";

/**
 * US1 routes (T052, contracts/api-v1.md §1, §3). Registered by tenant-routes.ts inside the tenant scope (behind
 * requireTenantContext). Order inside each handler: path id → service (role check, then per-child level → 404 +
 * audit) → body validation happens before the service only for routes WITHOUT a child id; for routes with a child
 * id the body is parsed after the level check, so a request about another organization's child is a 404 whatever
 * its body (route matrix, SC-003).
 */
type Res = (resource: "student" | "draft" | "assignment") => { config: { resource: string } };
const Id = z.object({ id: z.uuid() });
const ctx = (req: FastifyRequest) => req.tenant!;
const meta = (req: FastifyRequest) => ({ ip: req.ip, requestId: req.id });

/** 409 possible_duplicate carries the candidates (extension member of the problem body). */
async function withDuplicates<T>(reply: FastifyReply, fn: () => Promise<T>): Promise<T | FastifyReply> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof PossibleDuplicateError)
      return reply
        .code(409)
        .type("application/problem+json")
        .send({ ...toProblem(err), candidates: err.candidates });
    throw err;
  }
}

/** Unknown ids are answered exactly like out-of-scope ones (404), never 400. */
function idOf(req: FastifyRequest): string {
  const r = Id.safeParse(req.params);
  return r.success ? r.data.id : "00000000-0000-0000-0000-000000000000";
}

export function studentsRoutes(r: FastifyInstance, deps: ServiceDeps, res: Res): void {
  r.post("/api/v1/students/search", res("student"), async (req) =>
    searchStudents(deps, ctx(req), StudentSearchRequest.parse(req.body ?? {})),
  );

  r.post("/api/v1/students", res("student"), async (req, reply) => {
    const body = CreateStudentRequest.parse(req.body);
    return withDuplicates(reply, async () =>
      reply.code(201).send(await createStudent(deps, ctx(req), body, meta(req))),
    );
  });

  r.get("/api/v1/students/:id", res("student"), async (req) => getStudentDetail(deps, ctx(req), idOf(req)));

  r.patch("/api/v1/students/:id", res("student"), async (req, reply) => {
    const id = idOf(req);
    await getStudentLevelGuard(deps, req, id, "S1");
    const body = UpdateStudentRequest.parse(req.body);
    return withDuplicates(reply, () => updateStudent(deps, ctx(req), id, body, meta(req)));
  });

  r.post("/api/v1/students/:id/status", res("student"), async (req) => {
    const id = idOf(req);
    await getStudentLevelGuard(deps, req, id, "S1");
    return changeStatus(deps, ctx(req), id, ChangeStatusRequest.parse(req.body), meta(req));
  });

  // T051 (FR-006, FR-064, D-35): 🔐 re-authentication ≤ 15 minutes, Ⓜ MFA (matrix), narrow definer functions.
  r.post("/api/v1/students/:id/merge", res("student"), async (req) => {
    const id = idOf(req);
    await getStudentLevelGuard(deps, req, id, "S1");
    const body = MergeStudentRequest.parse(req.body);
    assertCan(ctx(req), "student.merge");
    requireRecentAuth(req.auth!, deps.clock.now());
    return mergeStudents(deps, ctx(req), id, body, meta(req));
  });
  // T195 (FR-006a, D-40): read-only preview; the merge above needs its token (bound to both profiles' data).
  r.post("/api/v1/students/:id/merge-preview", res("student"), async (req) => {
    const id = idOf(req);
    await getStudentLevelGuard(deps, req, id, "S1");
    const body = MergePreviewRequest.parse(req.body);
    return previewMerge(deps, ctx(req), id, body);
  });
  r.delete("/api/v1/students/:id", res("student"), async (req, reply) => {
    const id = idOf(req);
    await getStudentLevelGuard(deps, req, id, "S1");
    const body = DeleteStudentRequest.parse(req.body);
    assertCan(ctx(req), "student.delete_mistaken");
    requireRecentAuth(req.auth!, deps.clock.now());
    await deleteMistakenStudent(deps, ctx(req), id, body, meta(req));
    return reply.code(204).send();
  });

  r.get("/api/v1/students/:id/enrollments", res("student"), async (req) =>
    listEnrollments(deps, ctx(req), idOf(req)),
  );

  r.get("/api/v1/students/:id/guardians", res("student"), async (req) =>
    listGuardians(deps, ctx(req), idOf(req)),
  );

  r.post("/api/v1/students/:id/guardians", res("student"), async (req, reply) => {
    const id = idOf(req);
    await getStudentLevelGuard(deps, req, id, "S1");
    const body = AddGuardianRequest.parse(req.body);
    return reply.code(201).send(await addGuardianToStudent(deps, ctx(req), id, body, meta(req)));
  });

  r.post("/api/v1/guardians/lookup", res("student"), async (req) =>
    lookupGuardians(deps, ctx(req), GuardianLookupRequest.parse(req.body ?? {})),
  );

  r.get("/api/v1/student-drafts", res("draft"), async (req) => listDrafts(deps, ctx(req)));
  r.post("/api/v1/student-drafts", res("draft"), async (req, reply) =>
    reply.code(201).send(await createDraft(deps, ctx(req), StudentDraftRequest.parse(req.body).payload)),
  );
  r.put("/api/v1/student-drafts/:id", res("draft"), async (req) => {
    const id = idOf(req);
    // Ownership is checked first inside updateDraft (404 for someone else's draft whatever the body).
    return updateDraft(deps, ctx(req), id, () => StudentDraftRequest.parse(req.body).payload);
  });
  r.delete("/api/v1/student-drafts/:id", res("draft"), async (req, reply) => {
    await deleteDraft(deps, ctx(req), idOf(req));
    return reply.code(204).send();
  });

  // US2 (T064): assignments.
  r.get("/api/v1/students/:id/assignments", res("student"), async (req) =>
    listAssignments(deps, ctx(req), idOf(req), {
      includeEnded: (req.query as { includeEnded?: string }).includeEnded === "true",
    }),
  );
  r.post("/api/v1/students/:id/assignments", res("student"), async (req, reply) => {
    const id = idOf(req);
    await getStudentLevelGuard(deps, req, id, "S1");
    const body = AddAssignmentRequest.parse(req.body);
    return reply.code(201).send(await addAssignment(deps, ctx(req), id, body, meta(req)));
  });
  r.get("/api/v1/students/:id/assignable-members", res("student"), async (req) => {
    const id = idOf(req);
    await getStudentLevelGuard(deps, req, id, "S1");
    return listAssignableMembers(deps, ctx(req), id, AssignableMembersQuery.parse(req.query).careRole);
  });
  r.post("/api/v1/student-assignments/:id/end", res("assignment"), async (req) =>
    endAssignment(deps, ctx(req), idOf(req), () => EndAssignmentRequest.parse(req.body), meta(req)),
  );
  r.get("/api/v1/me/students", res("student"), async (req) => listMyAssignedStudents(deps, ctx(req)));
  // T056 / FR-073: IDs the device needs to erase offline drafts after an access loss.
  r.get("/api/v1/me/student-access", res("student"), async (req) =>
    getMyStudentAccess(deps, ctx(req), StudentAccessQuery.parse(req.query ?? {}).since),
  );
  r.get("/api/v1/students/:id/teacher-card", res("student"), async (req) =>
    getTeacherCard(deps, ctx(req), idOf(req)),
  );

  r.get("/api/v1/settings/students", res("student"), async (req) => getStudentSettings(deps, ctx(req)));
  r.put("/api/v1/settings/students", res("student"), async (req) =>
    updateStudentSettings(deps, ctx(req), UpdateStudentSettingsRequest.parse(req.body), meta(req)),
  );
}

/** Per-child level check before the body is parsed (see file header). */
async function getStudentLevelGuard(
  deps: ServiceDeps,
  req: FastifyRequest,
  id: string,
  level: "S0" | "S1",
): Promise<void> {
  await assertStudentLevel(deps.db, ctx(req), id, level);
}
