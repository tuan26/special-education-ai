"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Alert } from "@/components/ui/feedback";
import { FormAlert, focusFirstInvalid } from "@/components/ui/form-alert";
import { api, ensureCsrf } from "@/lib/api/instance";
import { ROUTES } from "@/lib/auth/routing";
import { splitApiError, toApiError } from "@/lib/forms";
import { vi } from "@/messages/vi";
import { NewPasswordField, passwordLengthError } from "./fields";

const t = vi.auth.reset;

function InvalidResetLink() {
  return (
    <div className="flex flex-col gap-4">
      <Alert tone="warning" title={t.invalidTitle}>
        {t.invalidBody}
      </Alert>
      <Button asChild block>
        <Link href="/quen-mat-khau">{t.requestNew}</Link>
      </Button>
    </div>
  );
}

/** Reset password from the e-mailed link. Every session is signed out, so the person signs in again. */
export function ResetForm() {
  const token = useSearchParams().get("token");
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ newPassword?: string | undefined; confirm?: string | undefined }>(
    {},
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void ensureCsrf();
  }, []);

  if (!token || invalid) return <InvalidResetLink />;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = {
      newPassword: passwordLengthError(password),
      confirm: password && confirm !== password ? vi.validation.passwordMismatch : undefined,
    };
    setErrors(next);
    setFormError(null);
    if (next.newPassword || next.confirm) return focusFirstInvalid(formRef);
    setSubmitting(true);
    try {
      await api.post("/auth/password/reset", { body: { token, newPassword: password } });
      router.replace(`${ROUTES.login}?dat-lai=1`);
    } catch (error) {
      const e = toApiError(error);
      if (e.code === "csrf_failed") await ensureCsrf();
      if (e.fieldErrors.some((f) => f.path === "token")) {
        setInvalid(true);
        return;
      }
      const { fields, form } = splitApiError(e, ["newPassword"]);
      setErrors(fields);
      setFormError(form);
      if (fields.newPassword) focusFirstInvalid(formRef);
      setSubmitting(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <FormAlert message={formError} />
      <NewPasswordField value={password} onChange={setPassword} error={errors.newPassword} />
      <TextField
        label={vi.auth.activate.confirmPassword}
        name="confirmPassword"
        autoComplete="new-password"
        revealable
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        error={errors.confirm}
        required
      />
      <Button type="submit" block loading={submitting} loadingText={t.submitting}>
        {t.submit}
      </Button>
    </form>
  );
}
