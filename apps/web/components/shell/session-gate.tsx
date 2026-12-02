"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { PageSkeleton, ErrorState } from "@/components/ui/feedback";
import { displayRole, useSession, type SessionView } from "@/lib/api/session";
import { vi } from "@/messages/vi";
import { AppShell } from "./app-shell";

const SessionContext = createContext<{ session: SessionView; reload: () => void } | null>(null);

export function useCurrentSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useCurrentSession must be used inside <SessionGate>");
  return value;
}

/** Loads the session for authenticated pages; redirects to login when there is none (U10 states). */
export function SessionGate({ children }: { children: ReactNode }) {
  const state = useSession();
  const router = useRouter();

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/dang-nhap");
  }, [state.status, router]);

  if (state.status === "loading" || state.status === "unauthenticated") {
    return (
      <main id="main" className="mx-auto max-w-4xl px-4 py-8">
        <PageSkeleton />
      </main>
    );
  }
  if (state.status === "error") {
    return (
      <main id="main" className="mx-auto max-w-xl px-4 py-12">
        <ErrorState title={vi.shell.sessionLoadError} body={state.error.message} onRetry={state.reload} />
      </main>
    );
  }
  const { session } = state;
  return (
    <SessionContext.Provider value={{ session, reload: state.reload }}>
      <AppShell
        role={session.mfaPending ? null : displayRole(session)}
        enabledModules={session.enabledModules}
        userName={session.user.displayName}
      >
        {children}
      </AppShell>
    </SessionContext.Provider>
  );
}
