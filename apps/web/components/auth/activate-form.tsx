"use client";

import { OrgRole } from "@sea/contracts";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button, textLinkClass } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Alert, ErrorState, PageSkeleton } from "@/components/ui/feedback";
import { FormAlert, focusFirstInvalid } from "@/components/ui/form-alert";
import { api, ensureCsrf } from "@/lib/api/instance";
import { afterSignInPath, ROUTES } from "@/lib/auth/routing";
import { normalizeOneTimeCode, oneTimeCodeLength } from "@/lib/format";
import { splitApiError, toApiError } from "@/lib/forms";
import { format, vi } from "@/messages/vi";
import { NewPasswordField, passwordLengthError } from "./fields";
import { PrivacyNotice } from "./privacy-notice";

const t = vi.auth.activate;
const SignInResult = z.object({ mfaRequired: z.boolean(), mfaSetupRequired: z.boolean() });
const Preview = z.union([
  z.object({
    valid: z.literal(true),
    organizationName: z.string(),
    email: z.string().nullable(),
    roles: z.array(z.string()),
    existingAccount: z.boolean(),
  }),
  z.object({ valid: z.literal(false) }),
]);
type ValidPreview = Extract<z.infer<typeof Preview>, { valid: true }>;

type Errors = Partial<
  Record<"displayName" | "newPassword" | "password" | "username" | "activationCode" | "privacy", string>
>;

const roleLabel = (r: string) => {
  const parsed = OrgRole.safeParse(r);
  return parsed.success ? vi.roles[parsed.data] : r;
};

/** Activation (US1, D-11): e-mail link (`?token=`) or username + activation code. */
export function ActivateForm() {
  const params = useSearchParams();
  const token = params.get("token");
  return (
    <>
      <p className="mt-1 mb-6 text-ink-muted">{token ? t.descriptionLink : t.descriptionCode}</p>
      {token ? <LinkActivation token={token} /> : <CodeActivation />}
    </>
  );
}

function useSignIn() {
  const router = useRouter();
  return useCallback(
    async (body: Record<string, unknown>) => {
      const result = await api.post("/auth/activate", { body, schema: SignInResult });
      router.replace(afterSignInPath(result));
    },
    [router],
  );
}

function InvalidLink() {
  return (
    <div className="flex flex-col gap-4">
      <Alert tone="warning" title={t.invalidTitle}>
        {t.invalidBody}
      </Alert>
      <Button asChild variant="secondary" block>
        <Link href={ROUTES.login}>{t.goToLogin}</Link>
      </Button>
    </div>
  );
}

function LinkActivation({ token }: { token: string }) {
  const [state, setState] = useState<
    { status: "loading" } | { status: "invalid" } | { status: "error"; message: string } | ValidPreview
  >({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await ensureCsrf();
      try {
        const preview = await api.post("/auth/activation/preview", { body: { token }, schema: Preview });
        if (!cancelled) setState(preview.valid ? preview : { status: "invalid" });
      } catch (error) {
        const e = toApiError(error);
        if (cancelled) return;
        // A malformed token is rejected by validation: same outcome as an expired one for the person.
        setState(e.status === 400 ? { status: "invalid" } : { status: "error", message: e.message });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  if ("status" in state) {
    if (state.status === "loading")
      return (
        <div className="flex flex-col gap-3">
          <p className="text-ink-muted">{t.checking}</p>
          <PageSkeleton />
        </div>
      );
    if (state.status === "invalid") return <InvalidLink />;
    return (
      <ErrorState
        body={state.message}
        onRetry={() => {
          setState({ status: "loading" });
          setAttempt((a) => a + 1);
        }}
      />
    );
  }
  return <LinkActivationForm token={token} preview={state} />;
}

function LinkActivationForm({ token, preview }: { token: string; preview: ValidPreview }) {
  const signIn = useSignIn();
  const formRef = useRef<HTMLFormElement>(null);
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const existing = preview.existingAccount;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Errors = {};
    if (existing) {
      if (!password)
        next.password = format(vi.validation.required, { field: t.currentPassword.toLowerCase() });
    } else {
      if (!displayName.trim())
        next.displayName = format(vi.validation.required, { field: t.displayName.toLowerCase() });
      next.newPassword = passwordLengthError(password);
    }
    if (!accepted) next.privacy = vi.validation.privacyRequired;
    const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v)) as Errors;
    setErrors(clean);
    setFormError(null);
    if (Object.keys(clean).length) return focusFirstInvalid(formRef);

    setSubmitting(true);
    try {
      await signIn(
        existing
          ? { token, password, acceptPrivacyNotice: true }
          : { token, displayName: displayName.trim(), newPassword: password, acceptPrivacyNotice: true },
      );
    } catch (error) {
      const e = toApiError(error);
      if (e.code === "csrf_failed") await ensureCsrf();
      if (e.fieldErrors.some((f) => f.path === "token")) {
        setInvalid(true);
        return;
      }
      const { fields, form } = splitApiError(e, ["displayName", "newPassword", "password"]);
      setErrors(fields);
      setFormError(form);
      if (Object.keys(fields).length) focusFirstInvalid(formRef);
      setSubmitting(false);
    }
  }

  if (invalid) return <InvalidLink />;

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <Alert tone="info">
        {format(t.invitation, {
          org: preview.organizationName,
          roles: preview.roles.map(roleLabel).join(", "),
        })}
      </Alert>
      {preview.email ? (
        <div className="flex flex-col gap-0.5">
          <p className="text-sm font-semibold">{t.emailLabel}</p>
          <p className="break-all">{preview.email}</p>
        </div>
      ) : null}
      <FormAlert message={formError} />
      {existing ? (
        <>
          <div>
            <h2 className="font-semibold">{t.existingTitle}</h2>
            <p className="text-ink-muted">{t.existingBody}</p>
          </div>
          <TextField
            label={t.currentPassword}
            name="password"
            autoComplete="current-password"
            revealable
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={errors.password}
            required
          />
        </>
      ) : (
        <>
          <TextField
            label={t.displayName}
            hint={t.displayNameHint}
            name="displayName"
            autoComplete="name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            error={errors.displayName}
            maxLength={120}
            required
          />
          <NewPasswordField value={password} onChange={setPassword} error={errors.newPassword} />
        </>
      )}
      <PrivacyNotice checked={accepted} onChange={setAccepted} error={errors.privacy} />
      <Button type="submit" block loading={submitting} loadingText={t.submitting}>
        {existing ? t.acceptInvite : t.submit}
      </Button>
    </form>
  );
}

function CodeActivation() {
  const signIn = useSignIn();
  const formRef = useRef<HTMLFormElement>(null);
  const [username, setUsername] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void ensureCsrf();
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Errors = {};
    if (!username.trim()) next.username = format(vi.validation.required, { field: t.username.toLowerCase() });
    const codeLength = oneTimeCodeLength(code);
    if (!codeLength)
      next.activationCode = format(vi.validation.required, { field: t.activationCode.toLowerCase() });
    else if (codeLength < 8 || codeLength > 20) next.activationCode = vi.validation.activationCodeFormat;
    next.newPassword = passwordLengthError(password);
    if (!accepted) next.privacy = vi.validation.privacyRequired;
    const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v)) as Errors;
    setErrors(clean);
    setFormError(null);
    if (Object.keys(clean).length) return focusFirstInvalid(formRef);

    setSubmitting(true);
    try {
      await signIn({
        username: username.trim(),
        activationCode: normalizeOneTimeCode(code),
        newPassword: password,
        acceptPrivacyNotice: true,
      });
    } catch (error) {
      const e = toApiError(error);
      if (e.code === "csrf_failed") await ensureCsrf();
      const { fields, form } = splitApiError(e, ["username", "activationCode", "newPassword"]);
      // "token" errors on this path mean the username/code pair is wrong or expired.
      setErrors(fields);
      setFormError(form);
      if (Object.keys(fields).length) focusFirstInvalid(formRef);
      setSubmitting(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <FormAlert message={formError} />
      <TextField
        label={t.username}
        hint={t.usernameHint}
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        error={errors.username}
        required
      />
      <TextField
        label={t.activationCode}
        hint={t.activationCodeHint}
        name="activationCode"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        onBlur={() => setCode((c) => normalizeOneTimeCode(c))}
        error={errors.activationCode}
        maxLength={30}
        required
      />
      <NewPasswordField value={password} onChange={setPassword} error={errors.newPassword} />
      <PrivacyNotice checked={accepted} onChange={setAccepted} error={errors.privacy} />
      <Button type="submit" block loading={submitting} loadingText={t.submitting}>
        {t.submit}
      </Button>
      <p className="text-center">
        <Link href={ROUTES.login} className={textLinkClass}>
          {t.haveAccount}
        </Link>
      </p>
    </form>
  );
}
