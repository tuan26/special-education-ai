import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { AppError } from "../../../shared/errors.ts";
import { requireAuth, requireRecentAuth } from "../application/guard.ts";
import {
  confirmEnrolment,
  disableMfa,
  listFactors,
  regenerateRecoveryCodes,
  removeFactor,
  startEnrolment,
  verifySecondFactor,
} from "../application/mfa/mfa.ts";
import { findSessionByAccessToken } from "../infra/sessions.ts";
import { COOKIE, setTokenCookies } from "./cookies.ts";
import { autoContext } from "./routes.ts";

const Code = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Mã gồm đúng 6 chữ số");
const Label = z.string().trim().min(1).max(40);

/** MFA endpoints (contracts §1). Setup/verify are reachable while MFA is pending; management needs step-up. */
export function mfaRoutes(app: FastifyInstance, deps: ServiceDeps) {
  const meta = (req: { ip: string; id: string }) => ({ ip: req.ip, requestId: req.id });

  /** After the second factor, the context may be picked automatically and tokens rotated. */
  async function afterMfa(
    req: Parameters<typeof autoContext>[1],
    reply: Parameters<typeof setTokenCookies>[0],
  ) {
    const token = req.cookies[COOKIE.access]!;
    const s = await findSessionByAccessToken(deps.db, token);
    if (!s) return;
    const tokens = await autoContext(deps, req, {
      accessToken: token,
      refreshToken: "",
      refreshExpiresAt: s.absolute_expires_at,
    });
    if (tokens.accessToken !== token) setTokenCookies(reply, tokens, deps.clock.now(), s.remember_device);
  }

  app.post("/api/v1/auth/mfa/setup", async (req) => {
    const auth = await requireAuth(deps, req, { allowMfaPending: true });
    if (auth.user.mfaEnabled) throw new AppError(409, "conflict", "Xác thực hai lớp đã được bật");
    const body = z.object({ label: Label.optional() }).parse(req.body ?? {});
    return startEnrolment(deps, auth, body.label ?? "Điện thoại");
  });

  app.post("/api/v1/auth/mfa/setup/confirm", async (req, reply) => {
    const auth = await requireAuth(deps, req, { allowMfaPending: true });
    const body = z.object({ code: Code }).parse(req.body);
    const out = await confirmEnrolment(deps, auth, { code: body.code }, meta(req));
    await afterMfa(req, reply);
    return { recoveryCodes: out.recoveryCodes ?? [] };
  });

  app.post("/api/v1/auth/mfa/verify", async (req, reply) => {
    const auth = await requireAuth(deps, req, { allowMfaPending: true });
    const body = z
      .union([z.object({ code: Code }), z.object({ recoveryCode: z.string().trim().min(8).max(20) })])
      .parse(req.body);
    const out = await verifySecondFactor(deps, auth, body, meta(req));
    await afterMfa(req, reply);
    return { recoveryCodesRemaining: out.recoveryCodesRemaining };
  });

  app.post("/api/v1/auth/mfa/disable", async (req, reply) => {
    const auth = await requireAuth(deps, req);
    requireRecentAuth(auth, deps.clock.now());
    await disableMfa(deps, auth, z.object({ code: Code }).parse(req.body).code, meta(req));
    return reply.code(204).send();
  });

  app.post("/api/v1/auth/mfa/recovery-codes", async (req) => {
    const auth = await requireAuth(deps, req);
    requireRecentAuth(auth, deps.clock.now());
    return { recoveryCodes: await regenerateRecoveryCodes(deps, auth, meta(req)) };
  });

  app.get("/api/v1/me/mfa-factors", async (req) => listFactors(deps, await requireAuth(deps, req)));

  app.post("/api/v1/me/mfa-factors", async (req) => {
    const auth = await requireAuth(deps, req);
    requireRecentAuth(auth, deps.clock.now());
    return startEnrolment(deps, auth, z.object({ label: Label }).parse(req.body).label);
  });

  app.post("/api/v1/me/mfa-factors/confirm", async (req, reply) => {
    const auth = await requireAuth(deps, req);
    requireRecentAuth(auth, deps.clock.now());
    const body = z.object({ factorId: z.uuid(), code: Code }).parse(req.body);
    await confirmEnrolment(deps, auth, body, meta(req));
    return reply.code(204).send();
  });

  app.delete("/api/v1/me/mfa-factors/:id", async (req, reply) => {
    const auth = await requireAuth(deps, req);
    requireRecentAuth(auth, deps.clock.now());
    await removeFactor(deps, auth, z.object({ id: z.uuid() }).parse(req.params).id, meta(req));
    return reply.code(204).send();
  });
}
