"use client";

import { useRef, useState, type FormEvent } from "react";
import { useReauth } from "@/components/shell/reauth";
import { useCurrentSession } from "@/components/shell/session-gate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Alert } from "@/components/ui/feedback";
import { FormAlert, focusFirstInvalid } from "@/components/ui/form-alert";
import { api } from "@/lib/api/instance";
import { looksLikeEmail } from "@/lib/format";
import { isReauthCancelled, splitApiError, toApiError } from "@/lib/forms";
import { format, vi } from "@/messages/vi";
import { ProfileSection } from "./section";

const t = vi.emailSettings;

/**
 * Recovery e-mail (FR-011, FR-016b): add or change; the address changes only after the link (30 min) is
 * opened. The API answers the same whether or not the address is used elsewhere.
 */
export function EmailSection() {
  const { session } = useCurrentSession();
  const withReauth = useReauth();
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const current = session.user.email;
  // GET /session has no verified flag; an e-mail still counted as missing means it is not verified yet.
  const unverified = Boolean(current) && session.recovery.missing.includes("email_or_second_device");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (!looksLikeEmail(email)) {
      setError(vi.validation.email);
      return focusFirstInvalid(formRef);
    }
    setError(undefined);
    setBusy(true);
    try {
      await withReauth(() => api.post("/me/email", { body: { email: email.trim() } }));
      setSent(format(t.sent, { email: email.trim() }));
      setOpen(false);
      setEmail("");
    } catch (e) {
      if (isReauthCancelled(e)) return;
      const { fields, form } = splitApiError(toApiError(e), ["email"]);
      setError(fields.email);
      setFormError(form);
      if (fields.email) focusFirstInvalid(formRef);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ProfileSection id="recovery-email" title={t.title} description={t.body}>
      {current ? (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold">{t.current}</p>
          <p className="flex flex-wrap items-center gap-2 break-all">
            {current}
            {unverified ? <Badge tone="warning">{t.unverified}</Badge> : null}
          </p>
        </div>
      ) : (
        <p className="text-ink-muted">{t.none}</p>
      )}
      {sent ? <Alert tone="success">{sent}</Alert> : null}
      {open ? (
        <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-3">
          <FormAlert message={formError} />
          <TextField
            label={t.newEmail}
            hint={t.newEmailHint}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={error}
          />
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
              {vi.common.cancel}
            </Button>
            <Button type="submit" loading={busy} loadingText={t.submitting}>
              {t.submit}
            </Button>
          </div>
        </form>
      ) : (
        <Button
          variant="secondary"
          className="sm:self-start"
          onClick={() => {
            setSent(null);
            setOpen(true);
          }}
        >
          {current ? t.change : t.add}
        </Button>
      )}
    </ProfileSection>
  );
}
