import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { unlockAccount } from "../application/unlock.ts";
import { confirmEmailChange, requestEmailChange } from "../application/email.ts";
import { recoverWithAccountCode, regenerateAccountCodes } from "../application/recovery/account-codes.ts";
import { completeOrgAssistedRecovery } from "../application/recovery/org-assisted.ts";
import { AppError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import {
  listNotifications,
  listSessions,
  markNotificationRead,
  revokeOwnSessions,
  updateProfile,
} from "../application/account.ts";
import { requireAuth, requireRecentAuth } from "../application/guard.ts";
import {
  changePassword,
  completePasswordReset,
  reauthenticate,
  requestPasswordReset,
} from "../application/password.ts";

/** Password, step-up, own sessions, notifications, profile (contracts §1). */
export function accountRoutes(app: FastifyInstance, deps: ServiceDeps) {
  const meta = (req: { ip: string; id: string }) => ({ ip: req.ip, requestId: req.id });

  app.post("/api/v1/auth/password/forgot", async (req, reply) => {
    const { email } = z.object({ email: z.email().max(254) }).parse(req.body);
    await requestPasswordReset(deps, email, meta(req));
    return reply.code(202).send({ accepted: true });
  });

  app.post("/api/v1/auth/recovery/account-code", async (req, reply) => {
    const body = z
      .object({
        username: z.string().trim().min(4).max(32),
        recoveryCode: z.string().trim().min(8).max(20),
        newPassword: z.string().max(1024),
      })
      .parse(req.body);
    await recoverWithAccountCode(deps, body, meta(req));
    return reply.code(204).send();
  });

  app.post("/api/v1/auth/recovery/complete", async (req, reply) => {
    const body = z
      .object({
        identifier: z.string().trim().min(3).max(254),
        resetCode: z.string().trim().min(8).max(20),
        newPassword: z.string().max(1024).optional(),
        resetMfa: z.boolean().optional(),
      })
      .parse(req.body);
    await completeOrgAssistedRecovery(deps, body, meta(req));
    return reply.code(204).send();
  });

  app.post("/api/v1/me/account-recovery-codes", async (req) => {
    const auth = await requireAuth(deps, req);
    requireRecentAuth(auth, deps.clock.now());
    if (!auth.user.username)
      throw new AppError(409, "conflict", "Chỉ tài khoản tên đăng nhập dùng mã khôi phục tài khoản");
    return { codes: await regenerateAccountCodes(deps, auth, meta(req)) };
  });

  app.post("/api/v1/me/email", async (req, reply) => {
    const auth = await requireAuth(deps, req);
    requireRecentAuth(auth, deps.clock.now());
    await requestEmailChange(
      deps,
      auth,
      z.object({ email: z.email().max(254) }).parse(req.body).email,
      meta(req),
    );
    return reply.code(202).send({ accepted: true });
  });

  app.post("/api/v1/auth/email/verify", async (req, reply) => {
    await confirmEmailChange(
      deps,
      z.object({ token: z.string().min(20).max(200) }).parse(req.body).token,
      meta(req),
    );
    return reply.code(204).send();
  });

  app.post("/api/v1/auth/unlock", async (req, reply) => {
    await unlockAccount(
      deps,
      z.object({ token: z.string().min(20).max(200) }).parse(req.body).token,
      meta(req),
    );
    return reply.code(204).send();
  });

  app.post("/api/v1/auth/password/reset", async (req, reply) => {
    const body = z
      .object({ token: z.string().min(20).max(200), newPassword: z.string().max(1024) })
      .parse(req.body);
    await completePasswordReset(deps, body, meta(req));
    return reply.code(204).send();
  });

  app.post("/api/v1/auth/password/change", async (req, reply) => {
    const auth = await requireAuth(deps, req);
    requireRecentAuth(auth, deps.clock.now());
    const body = z
      .object({ currentPassword: z.string().min(1).max(1024), newPassword: z.string().max(1024) })
      .parse(req.body);
    await changePassword(deps, auth, body, meta(req));
    return reply.code(204).send();
  });

  app.post("/api/v1/auth/reauth", async (req, reply) => {
    const auth = await requireAuth(deps, req);
    const body = z
      .object({
        password: z.string().min(1).max(1024),
        code: z
          .string()
          .trim()
          .regex(/^\d{6}$/)
          .optional(),
      })
      .parse(req.body);
    await reauthenticate(deps, auth, body, meta(req));
    return reply.code(204).send();
  });

  app.get("/api/v1/me/sessions", async (req) =>
    listSessions(deps, await requireAuth(deps, req, { allowMfaPending: true })),
  );

  app.delete("/api/v1/me/sessions/:id", async (req, reply) => {
    const auth = await requireAuth(deps, req, { allowMfaPending: true });
    await revokeOwnSessions(deps, auth, { id: z.object({ id: z.uuid() }).parse(req.params).id }, meta(req));
    return reply.code(204).send();
  });

  app.delete("/api/v1/me/sessions", async (req, reply) => {
    const auth = await requireAuth(deps, req, { allowMfaPending: true });
    z.object({ others: z.literal("true") }).parse(req.query);
    await revokeOwnSessions(deps, auth, { others: true }, meta(req));
    return reply.code(204).send();
  });

  app.get("/api/v1/me/security-notifications", async (req) => {
    const auth = await requireAuth(deps, req, { allowMfaPending: true });
    const q = z
      .object({ cursor: z.uuid().optional(), limit: z.coerce.number().int().min(1).max(100).default(20) })
      .parse(req.query);
    return listNotifications(deps, auth, q.cursor, q.limit);
  });

  app.post("/api/v1/me/security-notifications/:id/read", async (req, reply) => {
    const auth = await requireAuth(deps, req, { allowMfaPending: true });
    await markNotificationRead(deps, auth, z.object({ id: z.uuid() }).parse(req.params).id);
    return reply.code(204).send();
  });

  app.patch("/api/v1/me", async (req) => {
    const auth = await requireAuth(deps, req);
    const body = z.object({ displayName: z.string().trim().min(1).max(120) }).parse(req.body);
    await updateProfile(deps, auth, body, meta(req));
    return { displayName: body.displayName };
  });
}
