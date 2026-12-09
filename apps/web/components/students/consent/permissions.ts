"use client";

import { useCurrentSession } from "@/components/shell/session-gate";

/** US3 actions held by the active role (GET /session `permissions`); the API re-checks every one of them. */
export function usePermissions() {
  const { session } = useCurrentSession();
  const p = new Set(session.permissions);
  return {
    recordConsent: p.has("consent.record"),
    verifyRelationship: p.has("guardian.verify_relationship"),
    recordDsr: p.has("dsr.record"),
    processDsr: p.has("dsr.process"),
  };
}
