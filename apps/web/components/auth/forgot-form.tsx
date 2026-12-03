"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, textLinkClass } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Alert } from "@/components/ui/feedback";
import { FormAlert, focusFirstInvalid } from "@/components/ui/form-alert";
import { api, ensureCsrf } from "@/lib/api/instance";
import { ROUTES } from "@/lib/auth/routing";
import { looksLikeEmail } from "@/lib/format";
import { toApiError } from "@/lib/forms";
import { format, vi } from "@/messages/vi";

const t = vi.auth.forgot;

/** Forgot password (FR-018): the answer is the same whether or not the e-mail exists. */
export function ForgotForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const sentRef = useRef<HTMLDivElement>(null);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    void ensureCsrf();
  }, []);
  useEffect(() => {
    if (sent) sentRef.current?.focus();
  }, [sent]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = email.trim();
    const err = !value
      ? format(vi.validation.required, { field: t.email.toLowerCase() })
      : looksLikeEmail(value)
        ? undefined
        : vi.validation.email;
    setError(err);
    setFormError(null);
    if (err) return focusFirstInvalid(formRef);
    setSubmitting(true);
    try {
      await api.post("/auth/password/forgot", { body: { email: value } });
      setSent(true);
    } catch (e) {
      const apiError = toApiError(e);
      if (apiError.code === "csrf_failed") await ensureCsrf();
      if (apiError.status === 400) {
        setError(vi.validation.email);
        focusFirstInvalid(formRef);
      } else setFormError(apiError.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <div className="flex flex-col gap-4">
        <div ref={sentRef} tabIndex={-1} className="outline-none">
          <Alert tone="success" title={t.sentTitle}>
            {t.sentBody}
          </Alert>
        </div>
        <Button asChild variant="secondary" block>
          <Link href={ROUTES.login}>{t.backToLogin}</Link>
        </Button>
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <FormAlert message={formError} />
      <TextField
        label={t.email}
        hint={t.emailHint}
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={error}
        required
      />
      <Button type="submit" block loading={submitting} loadingText={t.submitting}>
        {t.submit}
      </Button>
      <Alert tone="info" title={t.noEmailTitle}>
        <p>{t.noEmailBody}</p>
        <Link
          href="/khoi-phuc"
          className="mt-1 inline-flex min-h-12 items-center font-semibold text-brand underline"
        >
          {vi.selfRecovery.link}
        </Link>
      </Alert>
      <p className="text-center">
        <Link href={ROUTES.login} className={textLinkClass}>
          {t.backToLogin}
        </Link>
      </p>
    </form>
  );
}
