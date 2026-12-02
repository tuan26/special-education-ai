import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { NotFoundError } from "../../../shared/errors.ts";
import { verifyDownload } from "./storage.ts";

/** Signed short-lived download (FR-031(b)): the link was issued after an authorization check, ≤ 5 minutes. */
export function fileRoutes(app: FastifyInstance, deps: ServiceDeps) {
  app.get("/api/v1/files/blob", async (req, reply) => {
    const { t } = z.object({ t: z.string().min(20).max(4000) }).parse(req.query);
    const grant = verifyDownload(deps.files.signingKey, t, deps.clock.now());
    if (!grant) throw NotFoundError();
    const data = await deps.files.storage.get(grant.key);
    if (!data) throw NotFoundError();
    return reply
      .header("Content-Type", grant.contentType)
      .header("Content-Disposition", `attachment; filename="${grant.fileName.replace(/[^\w.-]/g, "_")}"`)
      .header("X-Content-Type-Options", "nosniff")
      .send(data);
  });
}
