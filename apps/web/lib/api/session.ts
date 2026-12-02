"use client";

import { OrgRole } from "@sea/contracts";
import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { ApiError } from "./errors";
import { api } from "./instance";

/** GET /api/v1/session (minimal view in the foundation phase; see plan "Ghi chú triển khai"). */
export const SessionView = z.object({
  user: z.object({ id: z.string(), displayName: z.string() }),
  mfaPending: z.boolean(),
  activeOrg: z.string().nullable(),
  activeRole: OrgRole.nullable(),
  roles: z.array(z.object({ orgId: z.string(), role: OrgRole, branchId: z.string().nullable() })),
  enabledModules: z.array(z.string()).optional().default([]),
});
export type SessionView = z.infer<typeof SessionView>;

export type SessionState =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "error"; error: ApiError }
  | { status: "ready"; session: SessionView };

export function useSession(): SessionState & { reload: () => void } {
  const [state, setState] = useState<SessionState>({ status: "loading" });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api
      .get("/session", { schema: SessionView, signal: controller.signal })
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
  return { ...state, reload };
}

/** Role used to pick the menu: the server-side active role, else the first role (display only; the API enforces context). */
export function displayRole(session: SessionView): OrgRole | null {
  return session.activeRole ?? session.roles[0]?.role ?? null;
}
