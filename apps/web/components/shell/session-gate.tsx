"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { ErrorState, PageSkeleton } from "@/components/ui/feedback";
import { useSession, type SessionView } from "@/lib/api/session";
import { canSwitchRole, decideGate, ROUTES, type GateArea } from "@/lib/auth/routing";
import { OfflineDraftsGuard } from "@/lib/offline/sync";
import { vi } from "@/messages/vi";
import { AppShell } from "./app-shell";
import { PlatformShell } from "./platform-shell";
import { ReauthProvider } from "./reauth";

interface SessionContextValue {
  session: SessionView;
  /** Reload with the loading state (e.g. after an error). */
  reload: () => void;
  /** Quiet refetch that keeps the page's local state. */
  refresh: () => Promise<void>;
}
const SessionContext = createContext<SessionContextValue | null>(null);

export function useCurrentSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useCurrentSession must be used inside <SessionGate>");
  return value;
}

/**
 * Loads the session for authenticated pages and routes it (see `decideGate`): login when there is none,
 * MFA steps while pending, role picker when no context is chosen, platform shell in platform context.
 */
export function SessionGate({ area = "app", children }: { area?: GateArea; children: ReactNode }) {
  const state = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const decision = state.status === "ready" ? decideGate(state.session, area, pathname) : null;
  const redirectTo =
    state.status === "unauthenticated" ? ROUTES.login : decision?.kind === "redirect" ? decision.to : null;

  useEffect(() => {
    if (redirectTo) router.replace(redirectTo);
  }, [redirectTo, router]);

  if (state.status === "error") {
    return (
      <main id="main" className="mx-auto max-w-xl px-4 py-12">
        <ErrorState title={vi.shell.sessionLoadError} body={state.error.message} onRetry={state.reload} />
      </main>
    );
  }
  if (state.status !== "ready" || !decision || decision.kind === "redirect") {
    return (
      <main id="main" className="mx-auto max-w-4xl px-4 py-8">
        <PageSkeleton />
      </main>
    );
  }

  const { session } = state;
  const switchable = canSwitchRole(session);
  return (
    <SessionContext.Provider value={{ session, reload: state.reload, refresh: state.refresh }}>
      {/* FR-073: erase offline drafts of children this person can no longer reach. */}
      <OfflineDraftsGuard userId={session.user.id} activeRole={session.activeRole} />
      <ReauthProvider mfaEnabled={session.mfa.enabled}>
        {decision.shell === "platform" ? (
          <PlatformShell userName={session.user.displayName} canSwitchRole={switchable}>
            {children}
          </PlatformShell>
        ) : (
          <AppShell
            role={session.activeRole}
            enabledModules={session.enabledModules}
            permissions={session.permissions}
            userName={session.user.displayName}
            orgName={session.activeOrg?.name ?? null}
            canSwitchRole={switchable}
          >
            {children}
          </AppShell>
        )}
      </ReauthProvider>
    </SessionContext.Provider>
  );
}
