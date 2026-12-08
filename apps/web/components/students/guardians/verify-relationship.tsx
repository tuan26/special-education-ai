"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { VerifyFields, type Evidence } from "@/components/students/intake-flow";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toApiError } from "@/lib/forms";
import type { GuardianRelationship } from "@/lib/students/types";
import { useStudentData } from "@/lib/students/use-student-data";
import { format } from "@/messages/vi";
import { viConsent } from "@/messages/vi-consent";
import { viGuardians as t } from "@/messages/vi-guardians";

/**
 * "Xác minh quan hệ" (T197, FR-013, FR-027): the intake flow's verification step on its own, for a relationship that
 * needs verifying without recording consent now (e.g. no consent authority). Same fields (VerifyFields), same endpoint
 * (POST /guardian-relationships/{rid}/verify, V1 in person).
 */
export function VerifyRelationship({
  relationship: r,
  onVerified,
}: {
  relationship: GuardianRelationship;
  onVerified: (notice: string) => void;
}) {
  const data = useStudentData();
  const [open, setOpen] = useState(false);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setError(null);
    if (!evidence.length) return setError(viConsent.intake.evidenceRequired);
    setBusy(true);
    try {
      await data.verifyRelationship(r.id, {
        method: "V1_IN_PERSON_ORIGINALS",
        evidenceTypes: evidence,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setOpen(false);
      onVerified(format(t.verified, { name: r.guardian.fullName }));
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setEvidence([]);
          setNote("");
          setError(null);
          setOpen(true);
        }}
      >
        <ShieldCheck className="size-4" aria-hidden />
        {t.verify}
      </Button>
      {open ? (
        <ConfirmDialog
          open
          onOpenChange={(o) => (o ? undefined : setOpen(false))}
          title={t.verifyTitle}
          description={`${r.guardian.fullName} · ${t.verifyBody}`}
          confirmLabel={t.verifySubmit}
          busy={busy}
          error={error}
          onConfirm={() => void confirm()}
        >
          <VerifyFields evidence={evidence} onEvidence={setEvidence} note={note} onNote={setNote} />
        </ConfirmDialog>
      ) : null}
    </>
  );
}
