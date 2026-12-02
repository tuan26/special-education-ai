"use client";

import { useRef, useState, type FormEvent } from "react";
import { useCurrentSession } from "@/components/shell/session-gate";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Alert } from "@/components/ui/feedback";
import { FormAlert, focusFirstInvalid } from "@/components/ui/form-alert";
import { api } from "@/lib/api/instance";
import { splitApiError, toApiError } from "@/lib/forms";
import { format, vi } from "@/messages/vi";
import { ProfileSection } from "./section";

const t = vi.account;

/** Display name (editable); e-mail and username are shown, not asked again. */
export function AccountSection() {
  const { session, refresh } = useCurrentSession();
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(session.user.displayName);
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    setFormError(null);
    if (!name.trim()) {
      setError(format(vi.validation.required, { field: t.displayName.toLowerCase() }));
      return focusFirstInvalid(formRef);
    }
    setError(undefined);
    setBusy(true);
    try {
      await api.patch("/me", { body: { displayName: name.trim() } });
      await refresh();
      setSaved(true);
    } catch (e) {
      const { fields, form } = splitApiError(toApiError(e), ["displayName"]);
      setError(fields.displayName);
      setFormError(form);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ProfileSection id="account" title={t.section}>
      <dl className="grid gap-3 sm:grid-cols-2">
        {session.user.email ? (
          <div>
            <dt className="text-sm font-semibold">{t.email}</dt>
            <dd className="break-all">{session.user.email}</dd>
          </div>
        ) : null}
        {session.user.username ? (
          <div>
            <dt className="text-sm font-semibold">{t.username}</dt>
            <dd className="break-all">{session.user.username}</dd>
          </div>
        ) : null}
      </dl>
      <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-3">
        <FormAlert message={formError} />
        <TextField
          label={t.displayName}
          hint={t.displayNameHint}
          name="displayName"
          autoComplete="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setSaved(false);
          }}
          error={error}
          maxLength={120}
        />
        {saved ? <Alert tone="success">{t.nameSaved}</Alert> : null}
        <Button
          type="submit"
          variant="secondary"
          loading={busy}
          loadingText={vi.common.saving}
          className="sm:self-start"
        >
          {t.saveName}
        </Button>
      </form>
    </ProfileSection>
  );
}
