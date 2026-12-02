"use client";

import { Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { vi } from "@/messages/vi";

/** Copies text to the clipboard and announces the result. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [status, setStatus] = useState<"idle" | "ok" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("ok");
    } catch {
      setStatus("failed");
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <Button type="button" variant="secondary" onClick={copy} className="print:hidden">
        <Copy className="size-5" aria-hidden />
        {label}
      </Button>
      <p aria-live="polite" className="text-sm text-ink-muted print:hidden">
        {status === "ok" ? vi.auth.mfaSetup.copied : status === "failed" ? vi.auth.mfaSetup.copyFailed : ""}
      </p>
    </div>
  );
}
