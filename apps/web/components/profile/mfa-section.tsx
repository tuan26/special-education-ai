"use client";

import { Smartphone } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { z } from "zod";
import { OtpField } from "@/components/auth/fields";
import { MfaSetupWizard } from "@/components/mfa/mfa-setup-wizard";
import { RecoveryCodes } from "@/components/mfa/recovery-codes";
import { useReauth } from "@/components/shell/reauth";
import { useCurrentSession } from "@/components/shell/session-gate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert, ErrorState, Skeleton } from "@/components/ui/feedback";
import { api } from "@/lib/api/instance";
import { mfaMandatory, ROUTES } from "@/lib/auth/routing";
import { formatDate, formatDateTime, isOtp } from "@/lib/format";
import { isReauthCancelled, toApiError } from "@/lib/forms";
import { useLoader } from "@/lib/use-loader";
import { format, vi } from "@/messages/vi";

const t = vi.mfaSettings;
const MAX_DEVICES = 2;

const Factor = z.object({
  id: z.string(),
  label: z.string(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
});
type Factor = z.infer<typeof Factor>;
const Enrolment = z.object({ factorId: z.string(), otpauthUri: z.string(), secretDisplay: z.string() });
const RecoveryCodesBody = z.object({ recoveryCodes: z.array(z.string()) });

type Dialog = { kind: "remove"; factor: Factor } | { kind: "regenerate" } | { kind: "disable" } | null;

/** Two-step verification: status, devices (max 2), add/remove device, new recovery codes, turn off. */
export function MfaSection() {
  const { session, refresh } = useCurrentSession();
  if (!session.mfa.enabled) {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">{t.title}</h3>
          <Badge tone="warning">{t.off}</Badge>
        </div>
        <p className="text-ink-muted">{t.offBody}</p>
        <Button asChild className="sm:self-start">
          <Link href={`${ROUTES.mfaSetup}?tu=ca-nhan`}>{t.enable}</Link>
        </Button>
      </div>
    );
  }
  return <MfaEnabled mandatory={mfaMandatory(session)} onDisabled={refresh} />;
}

function MfaEnabled({ mandatory, onDisabled }: { mandatory: boolean; onDisabled: () => Promise<void> }) {
  const withReauth = useReauth();
  const factors = useLoader(() => api.get("/me/mfa-factors", { schema: z.array(Factor) }));
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | undefined>();
  const [newCodes, setNewCodes] = useState<string[] | null>(null);

  function openDialog(d: Dialog) {
    setDialog(d);
    setDialogError(null);
    setCode("");
    setCodeError(undefined);
    setNotice(null);
  }

  async function run(action: () => Promise<void>, conflictMessage: string) {
    setBusy(true);
    setDialogError(null);
    try {
      await withReauth(action);
      setDialog(null);
    } catch (e) {
      if (isReauthCancelled(e)) return;
      const apiError = toApiError(e);
      if (apiError.status === 409) setDialogError(conflictMessage);
      else if (apiError.status === 400) {
        setCodeError(vi.auth.mfa.invalidCode);
        setCode("");
      } else setDialogError(apiError.message);
    } finally {
      setBusy(false);
    }
  }

  function confirmDialog() {
    if (!dialog) return;
    if (dialog.kind === "remove") {
      const id = dialog.factor.id;
      void run(async () => {
        await api.delete(`/me/mfa-factors/${encodeURIComponent(id)}`);
        setNotice(t.removed);
        await factors.reload();
      }, t.lastDeviceLocked);
    } else if (dialog.kind === "regenerate") {
      void run(async () => {
        const out = await api.post("/auth/mfa/recovery-codes", { schema: RecoveryCodesBody });
        setNewCodes(out.recoveryCodes);
      }, vi.apiErrors.conflict);
    } else {
      if (!isOtp(code)) {
        setCodeError(vi.validation.otpFormat);
        return;
      }
      setCodeError(undefined);
      void run(async () => {
        await api.post("/auth/mfa/disable", { body: { code } });
        setNotice(t.disabled);
        await onDisabled();
      }, t.mandatory);
    }
  }

  const list = factors.state.status === "ready" ? factors.state.data : [];
  const canRemove = !mandatory || list.length > 1;

  if (newCodes) {
    return (
      <div className="flex flex-col gap-3">
        <h3 className="font-semibold">{vi.auth.mfaSetup.codesTitle}</h3>
        <RecoveryCodes codes={newCodes} doneLabel={t.codesDone} onDone={() => setNewCodes(null)} />
      </div>
    );
  }

  if (adding) {
    return (
      <div className="flex flex-col gap-3 rounded-control border border-line p-4">
        <MfaSetupWizard
          askLabel
          withRecoveryCodes={false}
          headingLevel={3}
          start={(label) =>
            withReauth(() => api.post("/me/mfa-factors", { body: { label }, schema: Enrolment }))
          }
          confirm={async (enrolment, otp) => {
            await withReauth(() =>
              api.post("/me/mfa-factors/confirm", { body: { factorId: enrolment.factorId, code: otp } }),
            );
            return null;
          }}
          describeError={(e) => (e.code === "conflict" ? t.maxDevices : null)}
          onCancel={() => setAdding(false)}
          onFinished={() => {
            setAdding(false);
            setNotice(t.deviceAddedDone);
            void factors.reload();
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">{t.title}</h3>
        <Badge tone="success">{t.on}</Badge>
      </div>
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <div className="flex flex-col gap-2">
        <h4 className="text-sm font-semibold">{t.devices}</h4>
        {factors.state.status === "loading" ? <Skeleton className="h-16 w-full" /> : null}
        {factors.state.status === "error" ? (
          <ErrorState body={factors.state.message} onRetry={factors.retry} />
        ) : null}
        {factors.state.status === "ready" ? (
          <ul className="flex flex-col gap-2">
            {list.map((f) => (
              <li
                key={f.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line px-4 py-3"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <Smartphone className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
                  <div className="min-w-0">
                    <p className="font-medium break-words">{f.label}</p>
                    <p className="text-sm text-ink-muted">
                      {format(t.deviceAdded, { date: formatDate(f.createdAt) })}
                      {" · "}
                      {f.lastUsedAt
                        ? format(t.deviceLastUsed, { date: formatDateTime(f.lastUsedAt) })
                        : t.neverUsed}
                    </p>
                  </div>
                </div>
                {canRemove ? (
                  <Button
                    variant="ghost"
                    onClick={() => openDialog({ kind: "remove", factor: f })}
                    aria-label={format(t.removeLabel, { label: f.label })}
                  >
                    {t.remove}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {factors.state.status === "ready" && mandatory && list.length === 1 ? (
          <p className="text-sm text-ink-muted">{t.lastDeviceLocked}</p>
        ) : null}
      </div>

      {factors.state.status === "ready" && list.length < MAX_DEVICES ? (
        <div className="flex flex-col gap-1">
          <p className="text-sm text-ink-muted">{t.addDeviceHint}</p>
          <Button
            variant="secondary"
            className="sm:self-start"
            onClick={() => {
              setNotice(null);
              setAdding(true);
            }}
          >
            {t.addDevice}
          </Button>
        </div>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="secondary" onClick={() => openDialog({ kind: "regenerate" })}>
          {t.regenerate}
        </Button>
        {!mandatory ? (
          <Button variant="ghost" onClick={() => openDialog({ kind: "disable" })}>
            {t.disable}
          </Button>
        ) : null}
      </div>
      {mandatory ? <p className="text-sm text-ink-muted">{t.mandatory}</p> : null}

      <ConfirmDialog
        open={dialog !== null}
        onOpenChange={(o) => (o ? undefined : setDialog(null))}
        title={
          dialog?.kind === "remove"
            ? format(t.removeTitle, { label: dialog.factor.label })
            : dialog?.kind === "disable"
              ? t.disableTitle
              : t.regenerateTitle
        }
        description={
          dialog?.kind === "remove"
            ? t.removeBody
            : dialog?.kind === "disable"
              ? t.disableBody
              : t.regenerateBody
        }
        confirmLabel={
          dialog?.kind === "remove"
            ? t.removeConfirm
            : dialog?.kind === "disable"
              ? t.disableConfirm
              : t.regenerateConfirm
        }
        variant={dialog?.kind === "regenerate" ? "primary" : "danger"}
        busy={busy}
        error={dialogError}
        onConfirm={confirmDialog}
      >
        {dialog?.kind === "disable" ? <OtpField value={code} onChange={setCode} error={codeError} /> : null}
      </ConfirmDialog>
    </div>
  );
}
