"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { CheckboxField, TextField } from "@/components/ui/field";
import { Alert } from "@/components/ui/feedback";
import { ApiError } from "@/lib/api/errors";
import { api, ensureCsrf } from "@/lib/api/instance";
import { afterSignInPath } from "@/lib/auth/routing";
import { format, vi } from "@/messages/vi";

const LoginResponse = z.object({ mfaRequired: z.boolean(), mfaSetupRequired: z.boolean() });
const t = vi.auth.login;

/** Login (US1, FR-012, FR-017). Generic error for wrong credentials; tokens stay in HttpOnly cookies. */
export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ identifier?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Obtain the CSRF cookie before the first state-changing request.
    void ensureCsrf();
  }, []);

  useEffect(() => {
    if (formError) errorRef.current?.focus();
  }, [formError]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors: typeof fieldErrors = {};
    if (!identifier.trim())
      errors.identifier = format(vi.validation.required, { field: t.identifier.toLowerCase() });
    if (!password) errors.password = format(vi.validation.required, { field: t.password.toLowerCase() });
    setFieldErrors(errors);
    setFormError(null);
    if (errors.identifier || errors.password) return;

    setSubmitting(true);
    try {
      const result = await api.post("/auth/login", {
        body: { identifier: identifier.trim(), password, rememberDevice: remember },
        schema: LoginResponse,
      });
      router.replace(afterSignInPath(result));
    } catch (error) {
      const e = error instanceof ApiError ? error : new ApiError({ status: 0, code: "unknown" });
      if (e.code === "csrf_failed") await ensureCsrf();
      setFormError(e.status === 401 ? t.invalidCredentials : e.message);
      setPassword("");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {params.get("het-phien") ? <Alert tone="info">{t.sessionExpired}</Alert> : null}
      {params.get("da-dang-xuat") ? <Alert tone="success">{t.loggedOut}</Alert> : null}
      {params.get("dat-lai") ? <Alert tone="success">{t.resetDone}</Alert> : null}
      {params.get("khoi-phuc") ? <Alert tone="success">{t.recovered}</Alert> : null}
      {formError ? (
        <div ref={errorRef} tabIndex={-1}>
          <Alert tone="danger">{formError}</Alert>
        </div>
      ) : null}
      <TextField
        label={t.identifier}
        hint={t.identifierHint}
        name="identifier"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        value={identifier}
        onChange={(e) => setIdentifier(e.target.value)}
        error={fieldErrors.identifier}
        required
      />
      <TextField
        label={t.password}
        name="password"
        autoComplete="current-password"
        revealable
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={fieldErrors.password}
        required
      />
      <CheckboxField
        label={t.rememberDevice}
        hint={t.rememberDeviceHint}
        checked={remember}
        onChange={(e) => setRemember(e.target.checked)}
      />
      <Button type="submit" block loading={submitting} loadingText={t.submitting}>
        {t.submit}
      </Button>
      <nav
        aria-label={t.helpLabel}
        className="flex flex-col items-center gap-1 sm:flex-row sm:justify-between"
      >
        <Link
          href="/quen-mat-khau"
          className="inline-flex min-h-12 items-center px-2 font-semibold text-brand underline-offset-4 hover:underline"
        >
          {t.forgot}
        </Link>
        <Link
          href="/kich-hoat"
          className="inline-flex min-h-12 items-center px-2 font-semibold text-brand underline-offset-4 hover:underline"
        >
          {t.haveCode}
        </Link>
      </nav>
    </form>
  );
}
