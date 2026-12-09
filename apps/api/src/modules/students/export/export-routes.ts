import { FullExportRequest } from "@sea/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { requireRecentAuth } from "../../identity/index.ts";
import { assertStudentLevel } from "../access/assert.ts";
import { assertCan } from "../core/tx.ts";
import { requestFullExport } from "./full-export.ts";

/**
 * US11 route (T155): POST /students/{id}/full-export 🔐Ⓜ. List exports use the 001 route POST /exports (tenant-routes)
 * with the `students.*` keys registered by registerStudentExporters. Order: role/MFA → child level (404 + audit) →
 * recent re-authentication → body.
 */
type Res = (resource: "student") => { config: { resource: string } };
const Id = z.object({ id: z.uuid() });

export function studentExportRoutes(r: FastifyInstance, deps: ServiceDeps, res: Res): void {
  r.post("/api/v1/students/:id/full-export", res("student"), async (req: FastifyRequest, reply) => {
    const p = Id.safeParse(req.params);
    const id = p.success ? p.data.id : "00000000-0000-0000-0000-000000000000";
    const c = req.tenant!;
    assertCan(c, "export.student_bundle");
    await assertStudentLevel(deps.db, c, id, "S1");
    requireRecentAuth(req.auth!, deps.clock.now());
    const body = FullExportRequest.parse(req.body);
    return reply
      .code(201)
      .send(await requestFullExport(deps, c, id, body, { ip: req.ip, requestId: req.id }));
  });
}
