"use client";

import { Printer } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/field";
import { vi } from "@/messages/vi";
import { CopyButton } from "./copy-button";

const t = vi.auth.mfaSetup;

/** Recovery codes shown once: copy, print, and an explicit "I saved them" before continuing. */
export function RecoveryCodes({
  codes,
  onDone,
  doneLabel = t.finish,
  description = t.codesBody,
}: {
  codes: string[];
  onDone: () => void;
  doneLabel?: string;
  description?: string;
}) {
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | undefined>();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!saved) {
      setError(t.savedRequired);
      (event.currentTarget.querySelector('input[type="checkbox"]') as HTMLInputElement | null)?.focus();
      return;
    }
    onDone();
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p className="text-ink-muted">{description}</p>
      <ol
        aria-label={t.codesListLabel}
        className="grid grid-cols-2 gap-2 rounded-control border border-line bg-canvas p-4 font-mono text-base"
      >
        {codes.map((code) => (
          <li key={code} className="text-center tracking-wider">
            {code}
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-2 sm:flex-row">
        <CopyButton text={codes.join("\n")} label={t.copyCodes} />
        <Button type="button" variant="secondary" onClick={() => window.print()} className="print:hidden">
          <Printer className="size-5" aria-hidden />
          {t.print}
        </Button>
      </div>
      <CheckboxField
        label={t.savedCheck}
        checked={saved}
        onChange={(e) => {
          setSaved(e.target.checked);
          if (e.target.checked) setError(undefined);
        }}
        error={error}
        className="print:hidden"
      />
      <Button type="submit" block className="print:hidden">
        {doneLabel}
      </Button>
    </form>
  );
}
