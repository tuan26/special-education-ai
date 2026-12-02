"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, ErrorState, PageSkeleton } from "@/components/ui/feedback";
import { api, ensureCsrf } from "@/lib/api/instance";
import { ROUTES } from "@/lib/auth/routing";
import { toApiError } from "@/lib/forms";
import { vi } from "@/messages/vi";

const t = vi.verifyEmail;

/** Confirms a new account e-mail from the link (POST /auth/email/verify). Works signed in or not. */
export function VerifyEmail() {
  const token = useSearchParams().get("token");
  const [state, setState] = useState<"checking" | "done" | "invalid" | { error: string }>(
    token ? "checking" : "invalid",
  );
  const [attempt, setAttempt] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      await ensureCsrf();
      try {
        await api.post("/auth/email/verify", { body: { token } });
        if (!cancelled) setState("done");
      } catch (e) {
        const apiError = toApiError(e);
        if (!cancelled) setState(apiError.status === 400 ? "invalid" : { error: apiError.message });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  useEffect(() => {
    if (state === "done" || state === "invalid") ref.current?.focus();
  }, [state]);

  if (state === "checking")
    return (
      <div className="flex flex-col gap-3">
        <p className="text-ink-muted">{t.checking}</p>
        <PageSkeleton />
      </div>
    );
  if (typeof state === "object")
    return (
      <ErrorState
        body={state.error}
        onRetry={() => {
          setState("checking");
          setAttempt((a) => a + 1);
        }}
      />
    );
  return (
    <div className="flex flex-col gap-4">
      <div ref={ref} tabIndex={-1} className="outline-none">
        {state === "done" ? (
          <Alert tone="success" title={t.doneTitle}>
            {t.doneBody}
          </Alert>
        ) : (
          <Alert tone="warning" title={t.invalidTitle}>
            {t.invalidBody}
          </Alert>
        )}
      </div>
      <Button asChild block>
        <Link href={ROUTES.profile}>{t.toProfile}</Link>
      </Button>
      <Button asChild variant="secondary" block>
        <Link href={ROUTES.login}>{t.toLogin}</Link>
      </Button>
    </div>
  );
}
