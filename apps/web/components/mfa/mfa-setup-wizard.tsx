"use client";

import { ShieldCheck, Smartphone } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { OtpField } from "@/components/auth/fields";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { FormAlert, focusFirstInvalid } from "@/components/ui/form-alert";
import type { ApiError } from "@/lib/api/errors";
import { ROUTES } from "@/lib/auth/routing";
import { isOtp } from "@/lib/format";
import { isReauthCancelled, toApiError } from "@/lib/forms";
import { format, vi } from "@/messages/vi";
import { CopyButton } from "./copy-button";
import { QrCode } from "./qr-code";
import { RecoveryCodes } from "./recovery-codes";

const t = vi.auth.mfaSetup;

export interface Enrolment {
  factorId: string;
  otpauthUri: string;
  secretDisplay: string;
}

type Step = "intro" | "scan" | "code" | "codes";

/**
 * Authenticator enrolment wizard, shared by first-time setup (/thiet-lap-xac-thuc) and "add a second
 * device" (profile). Steps: explain → QR + manual key → 6-digit code → recovery codes (first setup only).
 */
export function MfaSetupWizard({
  askLabel = false,
  withRecoveryCodes,
  start,
  confirm,
  onFinished,
  onCancel,
  describeError,
  headingLevel = 2,
}: {
  askLabel?: boolean;
  withRecoveryCodes: boolean;
  start: (label: string | undefined) => Promise<Enrolment>;
  /** Returns the recovery codes to show once, or null when none are issued. */
  confirm: (enrolment: Enrolment, code: string) => Promise<string[] | null>;
  onFinished: () => void;
  onCancel?: () => void;
  /** Custom message for an error (return null to use the default). */
  describeError?: (error: ApiError) => string | null;
  headingLevel?: 2 | 3;
}) {
  const [step, setStep] = useState<Step>("intro");
  const [label, setLabel] = useState<string>(t.deviceLabelDefault);
  const [labelError, setLabelError] = useState<string | undefined>();
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[]>([]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const firstRender = useRef(true);

  const total = withRecoveryCodes ? 4 : 3;
  const index = { intro: 1, scan: 2, code: 3, codes: 4 }[step];
  const Heading = headingLevel === 2 ? "h2" : "h3";

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  function fail(error: unknown) {
    if (isReauthCancelled(error)) return;
    const e = toApiError(error);
    if (e.status === 401) {
      window.location.assign(ROUTES.login);
      return;
    }
    setFormError(describeError?.(e) ?? e.message);
  }

  async function begin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (askLabel && !label.trim()) {
      setLabelError(t.deviceLabelRequired);
      return focusFirstInvalid(formRef);
    }
    setLabelError(undefined);
    setBusy(true);
    try {
      setEnrolment(await start(askLabel ? label.trim() : undefined));
      setStep("scan");
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }

  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enrolment) return;
    setFormError(null);
    if (!isOtp(code)) {
      setCodeError(vi.validation.otpFormat);
      return focusFirstInvalid(formRef);
    }
    setCodeError(undefined);
    setBusy(true);
    try {
      const issued = await confirm(enrolment, code);
      if (issued && issued.length) {
        setCodes(issued);
        setStep("codes");
      } else onFinished();
    } catch (error) {
      if (isReauthCancelled(error)) return;
      const e = toApiError(error);
      if (e.status === 400) {
        setCodeError(vi.auth.mfa.invalidCode);
        setCode("");
        focusFirstInvalid(formRef);
      } else fail(e);
    } finally {
      setBusy(false);
    }
  }

  const titles: Record<Step, string> = {
    intro: t.introTitle,
    scan: t.scanTitle,
    code: t.codeTitle,
    codes: t.codesTitle,
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-sm font-semibold text-brand">{format(t.stepOf, { step: index, total })}</p>
        <Heading ref={headingRef} tabIndex={-1} className="text-xl font-bold outline-none">
          {titles[step]}
        </Heading>
      </div>

      {step === "intro" ? (
        <form ref={formRef} onSubmit={begin} noValidate className="flex flex-col gap-4">
          <div className="flex gap-3">
            <ShieldCheck className="mt-0.5 size-6 shrink-0 text-brand" aria-hidden />
            <p>{t.introBody}</p>
          </div>
          <div className="flex gap-3">
            <Smartphone className="mt-0.5 size-6 shrink-0 text-brand" aria-hidden />
            <p>{t.introApp}</p>
          </div>
          {askLabel ? (
            <TextField
              label={t.deviceLabel}
              hint={t.deviceLabelHint}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={40}
              error={labelError}
            />
          ) : null}
          <FormAlert message={formError} />
          <Button type="submit" block loading={busy} loadingText={t.starting}>
            {t.introStart}
          </Button>
          {onCancel ? (
            <Button type="button" variant="ghost" block onClick={onCancel}>
              {vi.common.cancel}
            </Button>
          ) : null}
        </form>
      ) : null}

      {step === "scan" && enrolment ? (
        <div className="flex flex-col gap-4">
          <p>{t.scanBody}</p>
          <div className="flex justify-center">
            <QrCode value={enrolment.otpauthUri} label={t.qrLabel} />
          </div>
          <section aria-labelledby="manual-key" className="flex flex-col gap-2 rounded-control bg-canvas p-4">
            <h3 id="manual-key" className="font-semibold">
              {t.manualTitle}
            </h3>
            <p className="text-sm text-ink-muted">{t.manualBody}</p>
            <p className="text-sm font-semibold">{t.manualKey}</p>
            <p className="font-mono text-lg tracking-wider break-all" data-testid="mfa-secret">
              {enrolment.secretDisplay}
            </p>
            <CopyButton text={enrolment.secretDisplay.replace(/\s/g, "")} label={t.copyKey} />
          </section>
          <Button block onClick={() => setStep("code")}>
            {t.scanned}
          </Button>
          <Button variant="ghost" block onClick={() => setStep("intro")}>
            {vi.common.back}
          </Button>
        </div>
      ) : null}

      {step === "code" ? (
        <form ref={formRef} onSubmit={check} noValidate className="flex flex-col gap-4">
          <p>{t.codeBody}</p>
          <FormAlert message={formError} />
          <OtpField value={code} onChange={setCode} error={codeError} />
          <Button type="submit" block loading={busy} loadingText={t.confirming}>
            {t.confirm}
          </Button>
          <Button type="button" variant="ghost" block onClick={() => setStep("scan")}>
            {vi.common.back}
          </Button>
        </form>
      ) : null}

      {step === "codes" ? <RecoveryCodes codes={codes} onDone={onFinished} /> : null}
    </div>
  );
}
