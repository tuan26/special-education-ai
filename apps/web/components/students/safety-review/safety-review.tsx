"use client";

import { ShieldAlert } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { TextAreaField } from "@/components/ui/field";
import { toApiError } from "@/lib/forms";
import { vi } from "@/messages/vi";
import { type ItemView, recordsApi } from "../records/api";

const t = vi.students.records.safety;

/** "Cần rà soát" badge (FR-018c): always shown on a note kept visible after a withdrawal. */
export function NeedsReviewBadge({ item }: { item: ItemView }) {
  if (item.reviewStatus === "closed_hidden") return <Badge tone="neutral">{t.hidden}</Badge>;
  return item.needsReview ? <Badge tone="warning">{t.needsReview}</Badge> : null;
}

/**
 * Essential-safety toggle + consent review (T180, FR-018c, FQ-4/6). Toggle: lead specialist / managers, reason 10–300
 * characters. Review (owner / branch manager): confirm the basis (note 10–300) → the note stays visible in minimal
 * form with "Cần rà soát"; or hide it. Nothing is deleted automatically. The server decides every permission.
 */
export function SafetyActions({
  item,
  canMark,
  canDecide,
  onChanged,
}: {
  item: ItemView;
  canMark: boolean;
  canDecide: boolean;
  onChanged: () => void | Promise<void>;
}) {
  const [dialog, setDialog] = useState<"mark" | "review" | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (item.kind !== "safety_note" || item.status !== "active") return null;
  const reviewing = item.reviewStatus === "needs_review";

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setDialog(null);
      setNote("");
      await onChanged();
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {canMark && !item.reviewStatus ? (
        item.essentialSafety ? (
          <Button
            variant="secondary"
            loading={busy}
            onClick={() =>
              run(() => recordsApi.setEssential(item.id, { essential: false, version: item.version }))
            }
          >
            {t.unmark}
          </Button>
        ) : (
          <Button variant="secondary" onClick={() => setDialog("mark")}>
            <ShieldAlert aria-hidden className="size-4" /> {t.mark}
          </Button>
        )
      ) : null}
      {canDecide && reviewing ? <Button onClick={() => setDialog("review")}>{t.reviewTitle}</Button> : null}
      <ConfirmDialog
        open={dialog === "mark"}
        onOpenChange={(o) => setDialog(o ? "mark" : null)}
        title={t.markTitle}
        description={t.markBody}
        confirmLabel={t.mark}
        busy={busy}
        error={error}
        onConfirm={() =>
          void run(() =>
            recordsApi.setEssential(item.id, { essential: true, reasonNote: note, version: item.version }),
          )
        }
      >
        <TextAreaField
          label={t.reason}
          value={note}
          maxLength={300}
          onChange={(e) => setNote(e.target.value)}
        />
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === "review"}
        onOpenChange={(o) => setDialog(o ? "review" : null)}
        title={t.reviewTitle}
        description={t.reviewBody}
        confirmLabel={item.essentialSafety ? t.confirmBasis : t.hide}
        variant={item.essentialSafety ? "primary" : "danger"}
        busy={busy}
        error={error}
        onConfirm={() =>
          void run(() =>
            recordsApi.decideReview(
              item.id,
              item.essentialSafety
                ? { decision: "confirm_basis", basisNote: note, version: item.version }
                : { decision: "hide", version: item.version },
            ),
          )
        }
      >
        {item.essentialSafety ? (
          <>
            <TextAreaField
              label={t.basisNote}
              value={note}
              maxLength={300}
              onChange={(e) => setNote(e.target.value)}
            />
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void run(() => recordsApi.decideReview(item.id, { decision: "hide", version: item.version }))
              }
            >
              {t.hide}
            </Button>
          </>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
