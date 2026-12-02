"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Alert } from "@/components/ui/feedback";
import { FormAlert, focusFirstInvalid } from "@/components/ui/form-alert";
import { api } from "@/lib/api/instance";
import { ROUTES } from "@/lib/auth/routing";
import { isOtp, normalizeOneTimeCode, oneTimeCodeLength } from "@/lib/format";
import { toApiError } from "@/lib/forms";
import { format, vi } from "@/messages/vi";
import { OtpField } from "./fields";
import { SignOutLink } from "./sign-out-link";

const t = vi.auth.mfa;
const Verified = z.object({ recoveryCodesRemaining: z.number() });

/** Second step of sign-in (FR-013a): authenticator code, or a one-time recovery code. */
export function MfaVerifyForm() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const stateRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"code" | "recovery">("code");
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [locked, setLocked] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    if (locked || remaining !== null) stateRef.current?.focus();
  }, [locked, remaining]);

  function switchMode() {
    setMode((m) => (m === "code" ? "recovery" : "code"));
    setFieldError(undefined);
    setFormError(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    let body: { code: string } | { recoveryCode: string };
    if (mode === "code") {
      if (!isOtp(code)) {
        setFieldError(vi.validation.otpFormat);
        return focusFirstInvalid(formRef);
      }
      body = { code };
    } else {
      const len = oneTimeCodeLength(recovery);
      if (len < 8 || len > 20) {
        setFieldError(vi.validation.recoveryCodeFormat);
        return focusFirstInvalid(formRef);
      }
      body = { recoveryCode: normalizeOneTimeCode(recovery) };
    }
    setFieldError(undefined);
    setSubmitting(true);
    try {
      const result = await api.post("/auth/mfa/verify", { body, schema: Verified });
      if (mode === "recovery") {
        setRemaining(result.recoveryCodesRemaining);
        setSubmitting(false);
      } else router.replace(ROUTES.home);
    } catch (error) {
      const e = toApiError(error);
      setSubmitting(false);
      if (e.status === 429) setLocked(true);
      else if (e.status === 401) router.replace(ROUTES.login);
      else if (e.status === 400) {
        setFieldError(mode === "code" ? t.invalidCode : t.recoveryInvalid);
        if (mode === "code") setCode("");
        focusFirstInvalid(formRef);
      } else setFormError(e.message);
    }
  }

  if (locked) {
    return (
      <div className="flex flex-col gap-4">
        <div ref={stateRef} tabIndex={-1} className="outline-none">
          <Alert tone="danger" title={t.rateLimitedTitle}>
            {t.rateLimitedBody}
          </Alert>
        </div>
        <Button asChild block>
          <Link href={ROUTES.login}>{t.backToLogin}</Link>
        </Button>
      </div>
    );
  }

  if (remaining !== null) {
    return (
      <div className="flex flex-col gap-4">
        <div ref={stateRef} tabIndex={-1} className="outline-none">
          <Alert tone="warning" title={t.recoveryUsedTitle}>
            {format(t.recoveryRemaining, { n: remaining })}
          </Alert>
        </div>
        <Button block onClick={() => router.replace(ROUTES.home)}>
          {vi.common.continue}
        </Button>
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <FormAlert message={formError} />
      {mode === "code" ? (
        <OtpField value={code} onChange={setCode} error={fieldError} />
      ) : (
        <TextField
          label={t.recoveryCode}
          hint={t.recoveryCodeHint}
          name="recoveryCode"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder={t.recoveryPlaceholder}
          value={recovery}
          onChange={(e) => setRecovery(e.target.value)}
          error={fieldError}
          maxLength={30}
        />
      )}
      <Button type="submit" block loading={submitting} loadingText={t.submitting}>
        {t.submit}
      </Button>
      <Button type="button" variant="secondary" block onClick={switchMode}>
        {mode === "code" ? t.useRecovery : t.useCode}
      </Button>
      <SignOutLink />
    </form>
  );
}
