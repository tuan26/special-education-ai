"use client";

import { Building2, ChevronRight, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState, PageSkeleton } from "@/components/ui/feedback";
import { FormAlert } from "@/components/ui/form-alert";
import { api } from "@/lib/api/instance";
import { fetchSession, SessionView } from "@/lib/api/session";
import { hasActiveContext, isCurrentChoice, roleChoices, ROUTES, type RoleChoice } from "@/lib/auth/routing";
import { toApiError } from "@/lib/forms";
import { format, vi } from "@/messages/vi";

const t = vi.roleChooser;

const contextBody = (choice: RoleChoice) =>
  choice.kind === "platform" ? { platform: true } : { orgId: choice.orgId, role: choice.role };

/** Role picker (FR-019, U9): only for people with several organization/role pairs, or platform admins. */
export function RolePicker() {
  const router = useRouter();
  const [state, setState] = useState<
    { status: "loading" } | { status: "error"; message: string } | { status: "ready"; session: SessionView }
  >({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [applying, setApplying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const autoApplied = useRef(false);

  const apply = useCallback(
    async (choice: RoleChoice) => {
      setApplying(choice.key);
      setError(null);
      try {
        await api.post("/session/context", { body: contextBody(choice), schema: SessionView });
        router.replace(choice.kind === "platform" ? ROUTES.platformHome : ROUTES.home);
      } catch (e) {
        const apiError = toApiError(e);
        if (apiError.status === 401) return router.replace(ROUTES.login);
        setError(apiError.status === 404 ? vi.shell.roleSwitchFailed : apiError.message);
        setApplying(null);
      }
    },
    [router],
  );

  useEffect(() => {
    let cancelled = false;
    fetchSession()
      .then((session) => {
        if (cancelled) return;
        if (session.mfaPending)
          return router.replace(session.mfa.setupRequired ? ROUTES.mfaSetup : ROUTES.mfaVerify);
        const choices = roleChoices(session);
        if (choices.length === 0) return router.replace(ROUTES.home);
        setState({ status: "ready", session });
        // Exactly one choice and nothing selected yet: open it without asking (fewer steps, U3).
        if (choices.length === 1 && !hasActiveContext(session) && !autoApplied.current) {
          autoApplied.current = true;
          void apply(choices[0]!);
        }
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        const apiError = toApiError(e);
        if (apiError.status === 401) router.replace(ROUTES.login);
        else setState({ status: "error", message: apiError.message });
      });
    return () => {
      cancelled = true;
    };
  }, [router, apply, attempt]);

  if (state.status === "loading") return <PageSkeleton />;
  if (state.status === "error")
    return (
      <ErrorState
        body={state.message}
        onRetry={() => {
          setState({ status: "loading" });
          setAttempt((a) => a + 1);
        }}
      />
    );

  const { session } = state;
  const choices = roleChoices(session);
  return (
    <div className="flex flex-col gap-4">
      <FormAlert message={error} />
      <p role="status" aria-live="polite" className="sr-only">
        {applying ? t.applying : ""}
      </p>
      <ul aria-label={t.listLabel} className="flex flex-col gap-3">
        {choices.map((choice) => {
          const current = isCurrentChoice(session, choice);
          const Icon = choice.kind === "platform" ? ShieldCheck : Building2;
          const title = choice.kind === "platform" ? t.platformTitle : choice.orgName;
          const subtitle = choice.kind === "platform" ? null : vi.roles[choice.role];
          const detail =
            choice.kind === "platform"
              ? t.platformBody
              : choice.branchNames.length
                ? format(t.branches, { names: choice.branchNames.join(", ") })
                : t.orgWide;
          return (
            <li key={choice.key}>
              <button
                type="button"
                onClick={() => void apply(choice)}
                disabled={applying !== null}
                aria-busy={applying === choice.key || undefined}
                className="flex min-h-20 w-full items-center gap-4 rounded-card border border-line-strong bg-surface p-4 text-left hover:border-brand hover:bg-brand-soft disabled:opacity-60"
              >
                <Icon className="size-8 shrink-0 text-brand" aria-hidden />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-lg font-semibold break-words">{title}</span>
                  {subtitle ? <span className="font-medium">{subtitle}</span> : null}
                  <span className="text-sm text-ink-muted">{detail}</span>
                  {current ? (
                    <span>
                      <Badge tone="brand">{t.current}</Badge>
                    </span>
                  ) : null}
                </span>
                <ChevronRight className="size-6 shrink-0 text-ink-muted" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      {hasActiveContext(session) ? (
        <Button asChild variant="ghost" block>
          <Link href={session.platformContext ? ROUTES.platformHome : ROUTES.home}>{t.back}</Link>
        </Button>
      ) : null}
    </div>
  );
}
