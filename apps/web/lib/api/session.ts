"use client";

import { OrgRole } from "@sea/contracts";
import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { ApiError } from "./errors";
import { readDemoSession } from "../students/demo-session";
import { api } from "./instance";

export const RoleAssignment = z.object({
  orgId: z.string(),
  orgName: z.string(),
  role: OrgRole,
  branchId: z.string().nullable(),
  branchName: z.string().nullable(),
});
export type RoleAssignment = z.infer<typeof RoleAssignment>;

/** GET /api/v1/session and POST /session/context (contracts/api-v1.md §1). */
export const SessionView = z.object({
  user: z.object({
    id: z.string(),
    displayName: z.string(),
    email: z.string().nullable(),
    emailVerified: z.boolean().optional().default(false),
    username: z.string().nullable(),
  }),
  mfa: z.object({
    enabled: z.boolean(),
    verified: z.boolean(),
    setupRequired: z.boolean(),
    /** The person's roles require MFA: it cannot be turned off, the last device cannot be removed. */
    mandatory: z.boolean(),
  }),
  mfaPending: z.boolean(),
  isPlatformAdmin: z.boolean(),
  platformContext: z.boolean(),
  activeOrg: z.object({ id: z.string(), name: z.string() }).nullable(),
  activeRole: OrgRole.nullable(),
  roles: z.array(RoleAssignment),
  scopes: z.array(
    z.union([
      z.object({ kind: z.literal("org") }),
      z.object({ kind: z.literal("branch"), branchId: z.string(), branchName: z.string().nullable() }),
    ]),
  ),
  permissions: z.array(z.string()),
  enabledModules: z.array(z.string()),
  rememberDevice: z.boolean(),
  /** FR-013c(a): recovery methods still missing; admin actions answer 403 recovery_setup_required until done. */
  recovery: z.object({
    missing: z.array(z.enum(["recovery_codes", "email_or_second_device"])),
    accountCodesRemaining: z.number().nullable(),
    accountCodesLow: z.boolean(),
    /** CHK015: unused MFA recovery codes (null when MFA is off); reminder at ≤ 2. */
    mfaCodesRemaining: z.number().nullable().default(null),
    mfaCodesLow: z.boolean().default(false),
  }),
});
export type SessionView = z.infer<typeof SessionView>;

export type SessionState =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "error"; error: ApiError }
  | { status: "ready"; session: SessionView };

export const fetchSession = (signal?: AbortSignal) =>
  api.get("/session", { schema: SessionView, ...(signal ? { signal } : {}) });

/**
 * Loads the session. `reload()` shows the loading state again; `refresh()` refetches quietly so the page
 * keeps its local state (e.g. after renaming the account).
 */
export function useSession(): SessionState & { reload: () => void; refresh: () => Promise<void> } {
  const [state, setState] = useState<SessionState>({ status: "loading" });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    // Feature 002 interactive demo (synthetic adapter builds only, never production): a chosen demo role replaces
    // GET /session. See lib/students/demo-session.ts.
    const demo = readDemoSession();
    if (demo) {
      setState({ status: "ready", session: demo });
      return;
    }
    const controller = new AbortController();
    fetchSession(controller.signal)
      .then((session) => setState({ status: "ready", session }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) setState({ status: "unauthenticated" });
        else
          setState({
            status: "error",
            error: error instanceof ApiError ? error : new ApiError({ status: 0, code: "unknown" }),
          });
      });
    return () => controller.abort();
  }, [nonce]);

  const reload = useCallback(() => {
    setState({ status: "loading" });
    setNonce((v) => v + 1);
  }, []);
  const refresh = useCallback(async () => {
    if (readDemoSession()) return;
    try {
      const session = await fetchSession();
      setState({ status: "ready", session });
    } catch {
      // Keep the current view; the next navigation reloads the session.
    }
  }, []);
  return { ...state, reload, refresh };
}
