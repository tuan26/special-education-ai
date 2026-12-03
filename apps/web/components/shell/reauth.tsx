"use client";

import * as Dialog from "@radix-ui/react-dialog";
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { OtpField } from "@/components/auth/fields";
import { Button } from "@/components/ui/button";
import { contentClass, overlayClass } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/field";
import { FormAlert, focusFirstInvalid } from "@/components/ui/form-alert";
import { ApiError } from "@/lib/api/errors";
import { api } from "@/lib/api/instance";
import { isOtp } from "@/lib/format";
import { ReauthCancelled, toApiError } from "@/lib/forms";
import { format, vi } from "@/messages/vi";

type WithReauth = <T>(action: () => Promise<T>) => Promise<T>;
const ReauthContext = createContext<WithReauth | null>(null);

/**
 * `withReauth(action)` runs the action; on `403 reauth_required` it asks for the password (and the
 * 6-digit code when MFA is on), calls POST /auth/reauth, then retries the action once. Closing the
 * dialog rejects with `ReauthCancelled`, which callers ignore.
 */
export function useReauth(): WithReauth {
  const value = useContext(ReauthContext);
  if (!value) throw new Error("useReauth must be used inside <ReauthProvider>");
  return value;
}

export function ReauthProvider({ mfaEnabled, children }: { mfaEnabled: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const withReauth = useCallback<WithReauth>(async (action) => {
    try {
      return await action();
    } catch (error) {
      if (!(error instanceof ApiError && error.code === "reauth_required")) throw error;
      const ok = await new Promise<boolean>((resolve) => {
        resolver.current = resolve;
        setOpen(true);
      });
      if (!ok) throw new ReauthCancelled();
      return action();
    }
  }, []);

  function finish(ok: boolean) {
    setOpen(false);
    resolver.current?.(ok);
    resolver.current = null;
  }

  return (
    <ReauthContext.Provider value={withReauth}>
      {children}
      <Dialog.Root open={open} onOpenChange={(o) => (o ? undefined : finish(false))}>
        <Dialog.Portal>
          <Dialog.Overlay className={overlayClass} />
          <Dialog.Content className={contentClass}>
            {open ? <ReauthForm mfaEnabled={mfaEnabled} onDone={() => finish(true)} /> : null}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </ReauthContext.Provider>
  );
}

function ReauthForm({ mfaEnabled, onDone }: { mfaEnabled: boolean; onDone: () => void }) {
  const t = vi.reauth;
  const formRef = useRef<HTMLFormElement>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<{ password?: string | undefined; code?: string | undefined }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = {
      password: password ? undefined : format(vi.validation.required, { field: t.password.toLowerCase() }),
      code: mfaEnabled && !isOtp(code) ? vi.validation.otpFormat : undefined,
    };
    setErrors(next);
    setFormError(null);
    if (next.password || next.code) return focusFirstInvalid(formRef);
    setBusy(true);
    try {
      await api.post("/auth/reauth", { body: mfaEnabled ? { password, code } : { password } });
      onDone();
    } catch (error) {
      const e = toApiError(error);
      setBusy(false);
      setPassword("");
      setCode("");
      // Wrong password/code comes back as a validation error with a plain Vietnamese message.
      setFormError(e.fieldErrors[0]?.message ?? e.message);
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Dialog.Title className="text-lg font-semibold">{t.title}</Dialog.Title>
      <Dialog.Description className="text-ink-muted">
        {mfaEnabled ? t.bodyWithCode : t.body}
      </Dialog.Description>
      <FormAlert message={formError} />
      <TextField
        label={t.password}
        name="reauth-password"
        autoComplete="current-password"
        revealable
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={errors.password}
      />
      {mfaEnabled ? <OtpField label={t.code} value={code} onChange={setCode} error={errors.code} /> : null}
      <div className="mt-2 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Dialog.Close asChild>
          <Button type="button" variant="secondary" disabled={busy}>
            {vi.common.cancel}
          </Button>
        </Dialog.Close>
        <Button type="submit" loading={busy} loadingText={t.submitting}>
          {t.submit}
        </Button>
      </div>
    </form>
  );
}
