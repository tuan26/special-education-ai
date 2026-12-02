"use client";

import { useCurrentSession } from "@/components/shell/session-gate";
import type { ActorContext } from "@/lib/org/roles";

/** Current role, scopes and permissions for UI gating (the API enforces the same rules). */
export function useActor(): ActorContext & { orgName: string } {
  const { session } = useCurrentSession();
  return {
    activeRole: session.activeRole,
    scopes: session.scopes,
    permissions: session.permissions,
    orgName: session.activeOrg?.name ?? "",
  };
}
