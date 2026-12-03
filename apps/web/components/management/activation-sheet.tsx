"use client";

import { Printer, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/field";
import { sheetFields, type ActivationSheetData } from "@/lib/org/sheet";
import { format, vi } from "@/messages/vi";

const t = vi.sheet;

/**
 * One-time printable activation sheet for username accounts (D-11). Shown once: the manager prints or
 * hands it over and confirms before it is closed.
 */
export function ActivationSheet({ data, onDone }: { data: ActivationSheetData; onDone: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [origin, setOrigin] = useState("");
  const f = sheetFields(data, origin);

  useEffect(() => {
    setOrigin(window.location.origin);
    headingRef.current?.focus();
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmed) {
      setError(t.confirmRequired);
      event.currentTarget.querySelector<HTMLInputElement>('input[type="checkbox"]')?.focus();
      return;
    }
    onDone();
  }

  return (
    <div className="flex flex-col gap-4">
      <p
        role="alert"
        className="flex gap-2 rounded-control border border-warning/30 bg-warning-soft p-3 text-sm font-medium text-warning print:hidden"
      >
        <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
        {t.warning}
      </p>

      <article
        aria-labelledby="sheet-title"
        className="print-sheet flex flex-col gap-4 rounded-card border-2 border-dashed border-line-strong bg-surface p-5"
      >
        <h2 id="sheet-title" ref={headingRef} tabIndex={-1} className="text-xl font-bold outline-none">
          {t.title}
        </h2>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-ink-muted">{t.org}</dt>
            <dd className="font-semibold break-words">{data.orgName}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-muted">{t.person}</dt>
            <dd className="font-semibold break-words">{data.displayName}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-muted">{t.username}</dt>
            <dd className="font-mono text-lg font-semibold break-all" data-testid="sheet-username">
              {data.username}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-ink-muted">{t.code}</dt>
            <dd className="font-mono text-2xl font-bold tracking-wider" data-testid="sheet-code">
              {data.activationCode}
            </dd>
          </div>
        </dl>
        {f.expiresDate ? (
          <p className="text-sm font-medium">
            {format(t.expires, { time: f.expiresTime, date: f.expiresDate })}
          </p>
        ) : null}
        <section aria-labelledby="sheet-steps">
          <h3 id="sheet-steps" className="font-semibold">
            {t.stepsTitle}
          </h3>
          <ol className="ml-5 list-decimal text-sm">
            <li className="break-all">{format(t.step1, { url: f.activationUrl || "/kich-hoat" })}</li>
            <li>{t.step2}</li>
            <li>{t.step3}</li>
          </ol>
        </section>
        {f.recoveryCodes.length ? (
          <section aria-labelledby="sheet-recovery" className="flex flex-col gap-2 border-t border-line pt-3">
            <h3 id="sheet-recovery" className="font-semibold">
              {t.recoveryTitle}
            </h3>
            <p className="text-sm">{t.recoveryBody}</p>
            <ol aria-label={t.recoveryTitle} className="grid grid-cols-2 gap-2 font-mono sm:grid-cols-3">
              {f.recoveryCodes.map((c) => (
                <li
                  key={c}
                  className="rounded-control border border-line px-2 py-1 text-center tracking-wider"
                >
                  {c}
                </li>
              ))}
            </ol>
          </section>
        ) : null}
      </article>

      <form onSubmit={submit} noValidate className="flex flex-col gap-4 print:hidden">
        <Button type="button" variant="secondary" onClick={() => window.print()} className="sm:self-start">
          <Printer className="size-5" aria-hidden />
          {t.print}
        </Button>
        <CheckboxField
          label={t.confirm}
          checked={confirmed}
          onChange={(e) => {
            setConfirmed(e.target.checked);
            if (e.target.checked) setError(undefined);
          }}
          error={error}
        />
        <Button type="submit" block className="sm:w-auto sm:self-start">
          {vi.common.done}
        </Button>
      </form>
    </div>
  );
}
