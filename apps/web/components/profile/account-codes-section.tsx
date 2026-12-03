"use client";

import { useState } from "react";
import { z } from "zod";
import { RecoveryCodes } from "@/components/mfa/recovery-codes";
import { useReauth } from "@/components/shell/reauth";
import { useCurrentSession } from "@/components/shell/session-gate";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/feedback";
import { api } from "@/lib/api/instance";
import { isReauthCancelled, toApiError } from "@/lib/forms";
import { format, vi } from "@/messages/vi";
import { ProfileSection } from "./section";

const t = vi.accountCodes;
const Codes = z.object({ codes: z.array(z.string()) });

/** Username accounts: account recovery codes (FR-013a(b)); regenerating signs out other sessions. */
export function AccountCodesSection() {
  const { session, refresh } = useCurrentSession();
  const withReauth = useReauth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  if (!session.user.username) return null;
  const remaining = session.recovery.accountCodesRemaining;

  async function regenerate() {
    setBusy(true);
    setError(null);
    try {
      const out = await withReauth(() => api.post("/me/account-recovery-codes", { schema: Codes }));
      setOpen(false);
      setCodes(out.codes);
    } catch (e) {
      if (!isReauthCancelled(e)) setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ProfileSection id="account-codes" title={t.title} description={t.body}>
      {codes ? (
        <RecoveryCodes
          codes={codes}
          description={t.newCodesBody}
          doneLabel={vi.common.done}
          onDone={() => {
            setCodes(null);
            void refresh();
          }}
        />
      ) : (
        <>
          {session.recovery.accountCodesLow ? (
            <Alert tone="warning">{format(vi.recoverySetup.codesLowBody, { n: remaining ?? 0 })}</Alert>
          ) : (
            <p>{remaining ? format(t.remaining, { n: remaining }) : t.none}</p>
          )}
          <Button
            variant="secondary"
            className="sm:self-start"
            onClick={() => {
              setError(null);
              setOpen(true);
            }}
          >
            {t.regenerate}
          </Button>
        </>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t.regenerateTitle}
        description={t.regenerateBody}
        confirmLabel={t.confirm}
        busy={busy}
        error={error}
        onConfirm={() => void regenerate()}
      />
    </ProfileSection>
  );
}
