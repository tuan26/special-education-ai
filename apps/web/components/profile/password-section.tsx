"use client";

import { useRef, useState, type FormEvent } from "react";
import { NewPasswordField, passwordLengthError } from "@/components/auth/fields";
import { useReauth } from "@/components/shell/reauth";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Alert } from "@/components/ui/feedback";
import { FormAlert, focusFirstInvalid } from "@/components/ui/form-alert";
import { api } from "@/lib/api/instance";
import { isReauthCancelled, splitApiError, toApiError } from "@/lib/forms";
import { format, vi } from "@/messages/vi";

const t = vi.account;
type Errors = {
  currentPassword?: string | undefined;
  newPassword?: string | undefined;
  confirm?: string | undefined;
};

/** Change password (needs recent sign-in: the re-auth dialog opens on demand). Other devices are signed out. */
export function PasswordChange() {
  const withReauth = useReauth();
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  function reset() {
    setCurrent("");
    setNext("");
    setConfirm("");
    setErrors({});
    setFormError(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: Errors = {
      currentPassword: current
        ? undefined
        : format(vi.validation.required, { field: t.currentPassword.toLowerCase() }),
      newPassword: passwordLengthError(next),
      confirm: next && confirm !== next ? vi.validation.passwordMismatch : undefined,
    };
    setErrors(found);
    setFormError(null);
    if (Object.values(found).some(Boolean)) return focusFirstInvalid(formRef);
    setBusy(true);
    try {
      await withReauth(() =>
        api.post("/auth/password/change", { body: { currentPassword: current, newPassword: next } }),
      );
      reset();
      setOpen(false);
      setDone(true);
    } catch (e) {
      if (isReauthCancelled(e)) return;
      const { fields, form } = splitApiError(toApiError(e), ["currentPassword", "newPassword"]);
      setErrors(fields);
      setFormError(form);
      if (Object.keys(fields).length) focusFirstInvalid(formRef);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">{t.passwordTitle}</h3>
      {done ? <Alert tone="success">{t.passwordDone}</Alert> : null}
      {!open ? (
        <Button
          variant="secondary"
          className="sm:self-start"
          onClick={() => {
            setOpen(true);
            setDone(false);
          }}
        >
          {t.passwordOpen}
        </Button>
      ) : (
        <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-4">
          <FormAlert message={formError} />
          <TextField
            label={t.currentPassword}
            name="currentPassword"
            autoComplete="current-password"
            revealable
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            error={errors.currentPassword}
          />
          <NewPasswordField
            label={t.newPassword}
            value={next}
            onChange={setNext}
            error={errors.newPassword}
          />
          <TextField
            label={t.confirmPassword}
            name="confirmPassword"
            autoComplete="new-password"
            revealable
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={errors.confirm}
          />
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => {
                reset();
                setOpen(false);
              }}
            >
              {vi.common.cancel}
            </Button>
            <Button type="submit" loading={busy} loadingText={vi.common.saving}>
              {t.passwordSubmit}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
