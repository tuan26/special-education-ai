"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, textLinkClass } from "@/components/ui/button";
import { CheckboxField, TextField } from "@/components/ui/field";
import { FormAlert, focusFirstInvalid } from "@/components/ui/form-alert";
import { api, ensureCsrf } from "@/lib/api/instance";
import { ROUTES } from "@/lib/auth/routing";
import { normalizeOneTimeCode, oneTimeCodeLength } from "@/lib/format";
import { toApiError } from "@/lib/forms";
import { cn } from "@/lib/cn";
import { format, vi } from "@/messages/vi";
import { NewPasswordField, passwordLengthError } from "./fields";

const t = vi.selfRecovery;
type Path = "account" | "org";

/**
 * Self-service recovery (FR-013a/b, US7) for people without e-mail: (a) an account recovery code,
 * (b) a reset code handed out in person by the centre. The API answers the same generic error on any failure.
 */
export function SelfRecovery() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [path, setPath] = useState<Path>("account");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [resetMfa, setResetMfa] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void ensureCsrf();
  }, []);

  function choose(next: Path) {
    setPath(next);
    setErrors({});
    setFormError(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Record<string, string | undefined> = {};
    const nameLabel = path === "account" ? t.username : t.identifier;
    if (!name.trim()) next.name = format(vi.validation.required, { field: nameLabel.toLowerCase() });
    const len = oneTimeCodeLength(code);
    if (len < 8 || len > 20) next.code = vi.validation.recoveryCodeFormat;
    if (path === "account" || password) next.password = passwordLengthError(password);
    if (path === "org" && !password && !resetMfa) next.password = t.needOne;
    setErrors(next);
    setFormError(null);
    if (Object.values(next).some(Boolean)) return focusFirstInvalid(formRef);

    setBusy(true);
    try {
      if (path === "account")
        await api.post("/auth/recovery/account-code", {
          body: { username: name.trim(), recoveryCode: normalizeOneTimeCode(code), newPassword: password },
        });
      else
        await api.post("/auth/recovery/complete", {
          body: {
            identifier: name.trim(),
            resetCode: normalizeOneTimeCode(code),
            ...(password ? { newPassword: password } : {}),
            ...(resetMfa ? { resetMfa: true } : {}),
          },
        });
      router.replace(`${ROUTES.login}?khoi-phuc=1`);
    } catch (e) {
      const apiError = toApiError(e);
      if (apiError.code === "csrf_failed") await ensureCsrf();
      const pw = apiError.fieldErrors.find((f) => f.path === "newPassword");
      if (pw) {
        setErrors({ password: pw.message });
        focusFirstInvalid(formRef);
      } else setFormError(apiError.status === 400 ? t.failed : apiError.message);
      setCode("");
      setBusy(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 font-semibold">{t.choose}</legend>
        {(
          [
            ["account", t.accountCode, t.accountCodeHint],
            ["org", t.orgCode, t.orgCodeHint],
          ] as const
        ).map(([value, label, hint]) => (
          <label
            key={value}
            className={cn(
              "flex min-h-12 cursor-pointer gap-3 rounded-control border p-4",
              path === value ? "border-brand bg-brand-soft" : "border-line-strong",
            )}
          >
            <input
              type="radio"
              name="path"
              checked={path === value}
              onChange={() => choose(value)}
              className="mt-1 size-5 shrink-0 accent-brand"
            />
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold">{label}</span>
              <span className="text-sm text-ink-muted">{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <FormAlert message={formError} />
      <TextField
        label={path === "account" ? t.username : t.identifier}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.name}
      />
      <TextField
        label={path === "account" ? t.recoveryCode : t.resetCode}
        placeholder={t.codePlaceholder}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        onBlur={() => setCode((c) => normalizeOneTimeCode(c))}
        error={errors.code}
        maxLength={30}
      />
      <NewPasswordField
        label={path === "account" ? vi.auth.activate.newPassword : t.newPasswordOptional}
        value={password}
        onChange={setPassword}
        error={errors.password}
      />
      {path === "org" ? (
        <CheckboxField
          label={t.resetMfa}
          checked={resetMfa}
          onChange={(e) => setResetMfa(e.target.checked)}
        />
      ) : null}
      <Button type="submit" block loading={busy} loadingText={t.submitting}>
        {t.submit}
      </Button>
      <p className="text-center">
        <Link href={ROUTES.login} className={textLinkClass}>
          {vi.auth.forgot.backToLogin}
        </Link>
      </p>
    </form>
  );
}
