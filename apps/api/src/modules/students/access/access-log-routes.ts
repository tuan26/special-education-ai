import { AccessLogQuery } from "@sea/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { getStudentAccessLog } from "./access-log.ts";

/** US9 route (T144, contracts/api-v1.md §7): GET /students/{id}/access-log?from&to&action&cursor&limit. */
type Res = (resource: "student") => { config: { resource: string } };
const Id = z.object({ id: z.uuid() });

export function accessLogRoutes(r: FastifyInstance, deps: ServiceDeps, res: Res): void {
  r.get("/api/v1/students/:id/access-log", res("student"), async (req: FastifyRequest) => {
    const p = Id.safeParse(req.params);
    const id = p.success ? p.data.id : "00000000-0000-0000-0000-000000000000";
    return getStudentAccessLog(deps, req.tenant!, id, AccessLogQuery.parse(req.query ?? {}));
  });
}
