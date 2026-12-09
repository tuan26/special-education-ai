import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { type Kysely, sql } from "kysely";
import { ZodError } from "zod";
import type { AppConfig } from "./config/index.ts";
import type { DB } from "./db/types.ts";
import { accountRoutes, COOKIE, identityRoutes, mfaRoutes } from "./modules/identity/index.ts";
import type { ErrorReporter, JobKeyRing, JobQueue } from "./modules/platform/index.ts";
import { consentPlatformRoutes } from "./modules/consent/index.ts";
import { platformRoutes } from "./modules/tenancy/index.ts";
import { tenantRoutes } from "./tenant-routes.ts";
import type { ServiceDeps } from "./shared/deps.ts";
import { type Clock, systemClock } from "./shared/clock.ts";
import { AppError, NotFoundError, ValidationError, toProblem } from "./shared/errors.ts";
import { registerCsrf } from "./shared/http/csrf.ts";
import { registerSecurityHeaders } from "./shared/http/security-headers.ts";
import { newId } from "./shared/ids.ts";
import { createLogger } from "./shared/logger.ts";

/** HTTP application composition root (plan §Kiến trúc). `db` connects as app_user only. */
export interface AppDeps {
  db: Kysely<DB>;
  platformDb: Kysely<DB>;
  jobs: { queue: JobQueue; ring: JobKeyRing };
  mfaRing: ServiceDeps["mfaRing"];
  files: ServiceDeps["files"];
  config: Pick<AppConfig, "APP_ORIGIN" | "APP_ENV"> & { TRUST_PROXY?: string | undefined };
  clock?: Clock;
  reporter?: ErrorReporter;
  logger?: false;
  /** Test hook: capture structured logs (leak scan, T101). */
  logDestination?: NodeJS.WritableStream;
}

export function buildApp(deps: AppDeps): FastifyInstance {
  const clock = deps.clock ?? systemClock;
  const common = {
    genReqId: () => newId(),
    trustProxy: deps.config.TRUST_PROXY ?? false,
    bodyLimit: 64 * 1024,
  };
  const app: FastifyInstance =
    deps.logger === false
      ? Fastify({ ...common, logger: false })
      : (Fastify({
          ...common,
          loggerInstance: createLogger("info", deps.logDestination),
        }) as unknown as FastifyInstance);

  app.register(cookie);
  // Uploads: one file, 1 MB (logo); content is validated by type and re-encoded in the service (FR-031a).
  app.register(multipart, { limits: { fileSize: 1024 * 1024, files: 1, fields: 5 } });
  // Coarse per-IP shield only (R-16); precise login/secret throttling is DB-backed in the identity module.
  app.register(rateLimit, {
    max: 600,
    timeWindow: "1 minute",
    errorResponseBuilder: () =>
      new AppError(429, "rate_limited", "Bạn thao tác quá nhanh, vui lòng thử lại sau"),
  });
  app.register(async (root) => {
    await registerSecurityHeaders(root);
    registerCsrf(root, { allowedOrigin: deps.config.APP_ORIGIN, cookieName: COOKIE.csrf });

    root.setErrorHandler(async (err, req, reply) => {
      let appErr: AppError;
      if (err instanceof AppError) appErr = err;
      else if (err instanceof ZodError)
        appErr = ValidationError(err.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
      else if (
        (err as { statusCode?: number }).statusCode &&
        (err as { statusCode: number }).statusCode < 500
      ) {
        appErr = ValidationError([{ path: "", message: "Yêu cầu không hợp lệ" }]);
      } else {
        req.log?.error({ err }, "unhandled error");
        await deps.reporter?.capture(err, { source: "api" }).catch(() => undefined);
        appErr = new AppError(500, "internal_error", "Đã có lỗi xảy ra, vui lòng thử lại");
      }
      return reply.code(appErr.status).type("application/problem+json").send(toProblem(appErr));
    });
    root.setNotFoundHandler(async (_req, reply) =>
      reply.code(404).type("application/problem+json").send(toProblem(NotFoundError())),
    );

    root.get("/api/v1/health/live", async () => ({ status: "ok" }));
    root.get("/api/v1/health/ready", async () => {
      await sql`select 1`.execute(deps.db);
      return { status: "ok" };
    });
    const services: ServiceDeps = {
      db: deps.db,
      platformDb: deps.platformDb,
      clock,
      jobs: deps.jobs,
      mfaRing: deps.mfaRing,
      appOrigin: deps.config.APP_ORIGIN,
      files: deps.files,
      appEnv: deps.config.APP_ENV,
    };
    identityRoutes(root, services);
    mfaRoutes(root, services);
    accountRoutes(root, services);
    platformRoutes(root, services);
    consentPlatformRoutes(root, services); // US3 T079: platform data controls (SaaS admin only)
    tenantRoutes(root, services);
  });
  return app;
}
