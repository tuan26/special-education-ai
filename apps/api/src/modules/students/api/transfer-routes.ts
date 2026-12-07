import { BranchTransferListQuery, CreateTransferRequest, DecideTransferRequest } from "@sea/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { assertStudentLevel } from "../access/assert.ts";
import {
  cancelTransfer,
  createTransfer,
  decideTransfer,
  listStudentTransfers,
  listTransfers,
} from "../core/transfer-service.ts";

/**
 * US10 routes (T148, contracts/api-v1.md §7, FR-078 → FR-080). Registered by tenant-routes.ts inside the tenant scope.
 * Child routes check the per-child level before parsing the body (route matrix: other organization → 404).
 */
type Res = (resource: "student" | "transfer") => { config: { resource: string } };
const Id = z.object({ id: z.uuid() });
const ctx = (req: FastifyRequest) => req.tenant!;
const meta = (req: FastifyRequest) => ({ ip: req.ip, requestId: req.id });
function idOf(req: FastifyRequest): string {
  const r = Id.safeParse(req.params);
  return r.success ? r.data.id : "00000000-0000-0000-0000-000000000000";
}

export function transferRoutes(r: FastifyInstance, deps: ServiceDeps, res: Res): void {
  r.post("/api/v1/students/:id/transfers", res("student"), async (req, reply) => {
    const id = idOf(req);
    await assertStudentLevel(deps.db, ctx(req), id, "S1");
    const body = CreateTransferRequest.parse(req.body);
    return reply.code(201).send(await createTransfer(deps, ctx(req), id, body, meta(req)));
  });
  r.get("/api/v1/students/:id/transfers", res("student"), async (req) =>
    listStudentTransfers(deps, ctx(req), idOf(req)),
  );
  r.get("/api/v1/branch-transfers", res("transfer"), async (req) =>
    listTransfers(deps, ctx(req), BranchTransferListQuery.parse(req.query ?? {})),
  );
  r.post("/api/v1/branch-transfers/:id/accept", res("transfer"), async (req) =>
    decideTransfer(
      deps,
      ctx(req),
      idOf(req),
      "accept",
      () => DecideTransferRequest.parse(req.body ?? {}),
      meta(req),
    ),
  );
  r.post("/api/v1/branch-transfers/:id/reject", res("transfer"), async (req) =>
    decideTransfer(
      deps,
      ctx(req),
      idOf(req),
      "reject",
      () => DecideTransferRequest.parse(req.body ?? {}),
      meta(req),
    ),
  );
  r.post("/api/v1/branch-transfers/:id/cancel", res("transfer"), async (req) =>
    cancelTransfer(deps, ctx(req), idOf(req), meta(req)),
  );
}
