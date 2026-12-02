"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { z } from "zod";
import { MfaSetupWizard } from "@/components/mfa/mfa-setup-wizard";
import { Button } from "@/components/ui/button";
import { Alert, ErrorState, PageSkeleton } from "@/components/ui/feedback";
import { api } from "@/lib/api/instance";
import { fetchSession, type SessionView } from "@/lib/api/session";
import { ROUTES } from "@/lib/auth/routing";
import { toApiError } from "@/lib/forms";
import { vi } from "@/messages/vi";
import { SignOutLink } from "./sign-out-link";

const t = vi.auth.mfaSetup;
const Enrolment = z.object({ factorId: z.string(), otpauthUri: z.string(), secretDisplay: z.string() });
const Confirmed = z.object({ recoveryCodes: z.array(z.string()) });

/** First-time MFA setup: required for some roles right after sign-in, or chosen from the profile (`?tu=ca-nhan`). */
export function MfaSetupFlow() {
  const router = useRouter();
  const fromProfile = useSearchParams().get("tu") === "ca-nhan";
  const [state, setState] = useState<
    { status: "loading" } | { status: "error"; message: string } | { status: "ready"; session: SessionView }
  >({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchSession()
      .then((session) => !cancelled && setState({ status: "ready", session }))
      .catch((error: unknown) => {
        if (cancelled) return;
        const e = toApiError(error);
        if (e.status === 401) router.replace(ROUTES.login);
        else setState({ status: "error", message: e.message });
      });
    return () => {
      cancelled = true;
    };
  }, [router, attempt]);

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
  if (session.mfa.enabled) {
    return (
      <div className="flex flex-col gap-4">
        <Alert tone="success">{t.alreadyEnabled}</Alert>
        <Button asChild block>
          <Link href={session.mfaPending ? ROUTES.mfaVerify : ROUTES.home}>{vi.common.continue}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {session.mfa.setupRequired ? <Alert tone="info">{t.required}</Alert> : null}
      <MfaSetupWizard
        withRecoveryCodes
        start={() => api.post("/auth/mfa/setup", { body: {}, schema: Enrolment })}
        confirm={async (_enrolment, code) =>
          (await api.post("/auth/mfa/setup/confirm", { body: { code }, schema: Confirmed })).recoveryCodes
        }
        describeError={(e) => (e.code === "conflict" ? t.alreadyEnabled : null)}
        // The session gate picks the next stop: role picker when there are several roles, else home.
        onFinished={() => router.replace(fromProfile ? ROUTES.profile : ROUTES.home)}
        {...(fromProfile ? { onCancel: () => router.replace(ROUTES.profile) } : {})}
      />
      {session.mfaPending ? <SignOutLink /> : null}
    </div>
  );
}
