import { OrgRole } from "@sea/contracts";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { sql } from "kysely";
import { z } from "zod";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { activateWithCode, activateWithLink } from "../application/activate.ts";
import { login, logout, refresh, openSession } from "../application/auth.ts";
import { sessionView, singleContext, switchContext } from "../application/context.ts";
import { loadAuthState, requireAuth } from "../application/guard.ts";
import { newToken, hashToken } from "../domain/tokens.ts";
import { findSessionByAccessToken, type IssuedTokens } from "../infra/sessions.ts";
import { clearTokenCookies, COOKIE, ensureDevice, requestMeta, setTokenCookies } from "./cookies.ts";

const LoginBody = z.object({
  identifier: z.string().trim().min(3).max(254),
  password: z.string().min(1).max(1024),
  rememberDevice: z.boolean().optional().default(false),
});
const ContextBody = z.union([
  z.object({ orgId: z.uuid(), role: OrgRole }),
  z.object({ platform: z.literal(true) }),
]);
const ActivateBody = z.union([
  z.object({
    token: z.string().min(20).max(200),
    displayName: z.string().max(120).optional(),
    newPassword: z.string().max(1024).optional(),
    password: z.string().max(1024).optional(),
    acceptPrivacyNotice: z.literal(true),
  }),
  z.object({
    username: z.string().trim().min(4).max(32),
    activationCode: z.string().trim().min(8).max(20),
    newPassword: z.string().max(1024),
    acceptPrivacyNotice: z.literal(true),
  }),
]);

/**
 * After a credential step, pick the organization/role automatically when there is exactly one choice and MFA
 * is not pending; returns the tokens to set (the originals when nothing changed).
 */
export async function autoContext(
  deps: ServiceDeps,
  req: FastifyRequest,
  tokens: IssuedTokens,
): Promise<IssuedTokens> {
  const s = await findSessionByAccessToken(deps.db, tokens.accessToken);
  if (!s) return tokens;
  const auth = await loadAuthState(deps, s);
  const target = !auth.mfaPending ? singleContext(auth) : null;
  if (!target) return tokens;
  return switchContext(deps, auth, target, { ip: req.ip, requestId: req.id });
}

async function finishSignIn(
  deps: ServiceDeps,
  req: FastifyRequest,
  reply: FastifyReply,
  tokens: IssuedTokens & { rememberDevice: boolean },
) {
  const now = deps.clock.now();
  const final = await autoContext(deps, req, tokens);
  setTokenCookies(reply, final, now, tokens.rememberDevice);
  const s = (await findSessionByAccessToken(deps.db, final.accessToken))!;
  const auth = await loadAuthState(deps, s);
  return { mfaRequired: auth.mfaVerifyRequired, mfaSetupRequired: auth.mfaSetupRequired };
}

export function identityRoutes(app: FastifyInstance, deps: ServiceDeps) {
  app.get("/api/v1/auth/csrf", async (req, reply) => {
    const existing = req.cookies[COOKIE.csrf];
    const token = existing && existing.length >= 32 ? existing : newToken();
    reply.setCookie(COOKIE.csrf, token, { httpOnly: false, secure: true, sameSite: "strict", path: "/" });
    return { csrfToken: token };
  });

  app.post("/api/v1/auth/login", async (req, reply) => {
    const body = LoginBody.parse(req.body);
    const meta = ensureDevice(req, reply);
    const { tokens } = await login(deps, body, meta);
    return finishSignIn(deps, req, reply, tokens);
  });

  app.post("/api/v1/auth/refresh", async (req, reply) => {
    const now = deps.clock.now();
    try {
      const tokens = await refresh(deps, req.cookies[COOKIE.refresh], requestMeta(req));
      setTokenCookies(
        reply,
        tokens,
        now,
        tokens.refreshExpiresAt.getTime() - now.getTime() > 24 * 3600 * 1000,
      );
      return reply.code(204).send();
    } catch (err) {
      if ((err as { status?: number }).status === 401) clearTokenCookies(reply);
      throw err;
    }
  });

  app.post("/api/v1/auth/logout", async (req, reply) => {
    await logout(deps, req.cookies[COOKIE.access], requestMeta(req));
    clearTokenCookies(reply);
    return reply.code(204).send();
  });

  app.get("/api/v1/session", async (req) => {
    const auth = await requireAuth(deps, req, { allowMfaPending: true });
    return sessionView(deps, auth);
  });

  app.post("/api/v1/session/context", async (req, reply) => {
    const auth = await requireAuth(deps, req);
    const body = ContextBody.parse(req.body);
    const tokens = await switchContext(deps, auth, body, { ip: req.ip, requestId: req.id });
    setTokenCookies(reply, tokens, deps.clock.now(), auth.session.remember_device);
    const s = (await findSessionByAccessToken(deps.db, tokens.accessToken))!;
    return sessionView(deps, await loadAuthState(deps, s));
  });

  /** Shows who invited whom before activation, so the person only types what is missing (UX). */
  app.post("/api/v1/auth/activation/preview", async (req) => {
    const { token } = z.object({ token: z.string().min(20).max(200) }).parse(req.body);
    const inv = (
      await sql<{
        organization_name: string;
        kind: string;
        email: string | null;
        intended_roles: { role: string }[];
        expires_at: Date;
        used_at: Date | null;
        revoked_at: Date | null;
      }>`
      select * from auth_invitation_by_token(${hashToken(token)})`.execute(deps.db)
    ).rows[0];
    const now = deps.clock.now();
    if (
      !inv ||
      inv.kind !== "email_invite" ||
      inv.used_at ||
      inv.revoked_at ||
      inv.expires_at.getTime() <= now.getTime()
    )
      return { valid: false };
    const existing = (
      await sql<{ has_password: boolean }>`select has_password from auth_user_by_email(${inv.email})`.execute(
        deps.db,
      )
    ).rows[0];
    return {
      valid: true,
      organizationName: inv.organization_name,
      email: inv.email,
      roles: inv.intended_roles.map((r) => r.role),
      existingAccount: !!existing?.has_password,
    };
  });

  app.post("/api/v1/auth/activate", async (req, reply) => {
    const body = ActivateBody.parse(req.body);
    const meta = ensureDevice(req, reply);
    const { userId } =
      "token" in body
        ? await activateWithLink(deps, body, { ip: req.ip, requestId: req.id })
        : await activateWithCode(deps, body, { ip: req.ip, requestId: req.id });
    const tokens = await openSession(deps, userId, false, meta);
    return finishSignIn(deps, req, reply, tokens);
  });
}
