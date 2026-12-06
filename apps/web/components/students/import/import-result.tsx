"use client";

import { CheckCircle2, Download, Undo2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type RefObject } from "react";
import { useReauth } from "@/components/shell/reauth";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/feedback";
import { formatDateTime } from "@/lib/format";
import { isReauthCancelled, toApiError } from "@/lib/forms";
import { format, vi } from "@/messages/vi";
import { Card } from "./card";
import { pollUntil, useImportData, type Batch, type Result } from "./import-data";

const t = vi.students.import;
const COUNT_KEYS = ["created", "filled", "skipped", "error", "failed", "rejectedFields"] as const;

/**
 * Step 5: progress while importing, then the result (counts, rejected fields by row/column/reason — never values,
 * failed rows, error report link for 24 h), undo within 48 h (🔐 re-authentication) and the manual-undo list.
 */
export function ResultStep({
  batch,
  headingRef,
  finished,
  onBatch,
  onNewImport,
}: {
  batch: Batch;
  headingRef: RefObject<HTMLHeadingElement | null>;
  finished: boolean;
  onBatch: (b: Batch) => void;
  onNewImport: () => void;
}) {
  const data = useImportData();
  const withReauth = useReauth();
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [undoOpen, setUndoOpen] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [undoError, setUndoError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Background job: poll while importing / undoing, then load the result report.
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const b = finished
          ? batch
          : await pollUntil(
              () => data.getBatch(batch.id),
              (x) => x.status !== "importing",
              { signal: ctrl.signal },
            );
        if (ctrl.signal.aborted) return;
        if (b !== batch) onBatch(b);
        setResult(await data.result(batch.id));
      } catch (e) {
        if (!ctrl.signal.aborted) setError(toApiError(e).message);
      }
    })();
    return () => ctrl.abort();
  }, [data, batch.id, batch.status, finished]);

  async function undo() {
    setUndoing(true);
    setUndoError(null);
    try {
      await withReauth(() => data.undo(batch.id));
      const b = await pollUntil(
        () => data.getBatch(batch.id),
        (x) => x.status === "undone",
      );
      setUndoOpen(false);
      setNotice(t.undone);
      setResult(null);
      onBatch(b);
    } catch (e) {
      if (isReauthCancelled(e)) return;
      setUndoError(toApiError(e).message);
    } finally {
      setUndoing(false);
    }
  }

  const status = batch.status as keyof typeof t.resultStatus;
  return (
    <Card>
      <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold outline-none">
        {t.resultTitle}
      </h2>
      {!finished ? (
        <p role="status" className="text-ink-muted">
          {t.importing}
        </p>
      ) : null}
      {notice ? (
        <Alert tone="success">
          {notice}
        </Alert>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {finished && t.resultStatus[status] ? (
        <p className="flex items-center gap-2 text-lg font-semibold">
          <CheckCircle2 className="size-6 text-success" aria-hidden />
          {t.resultStatus[status]}
        </p>
      ) : null}
      {result ? (
        <>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {COUNT_KEYS.map((k) => (
              <div key={k} className="flex flex-col rounded-control border border-line p-2">
                <dt className="text-xs text-ink-muted">{t.resultCounts[k]}</dt>
                <dd className="text-xl font-bold">{result.counts[k]}</dd>
              </div>
            ))}
          </dl>
          {result.guidanceVi.map((g) => (
            <Alert key={g} tone="info">
              {g}
            </Alert>
          ))}
          {result.rejectedFields.length ? (
            <details className="rounded-control border border-line p-3">
              <summary className="cursor-pointer font-semibold">
                {t.rejectedListTitle} ({result.rejectedFields.length})
              </summary>
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {result.rejectedFields.map((f) => (
                  <li key={`${f.rowNumber}-${f.column}`}>
                    {format(t.rejectedItem, {
                      row: f.rowNumber,
                      column: f.columnHeader ?? "",
                      reason: t.rejectionReasons[f.reason],
                    })}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {result.failedRows.length ? (
            <div className="flex flex-col gap-1">
              <h3 className="font-semibold">{t.failedRowsTitle}</h3>
              <ul className="flex flex-col gap-1 text-sm">
                {result.failedRows.map((r) => (
                  <li key={r.rowNumber}>
                    {format(t.row, { row: r.rowNumber })}: {r.messageVi}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {result.manualUndo.length ? (
            <div className="flex flex-col gap-1">
              <h3 className="font-semibold">{t.manualTitle}</h3>
              <ul className="flex flex-col gap-1 text-sm">
                {result.manualUndo.map((m) => (
                  <li key={m.rowNumber}>
                    {format(t.manualItem, {
                      row: m.rowNumber,
                      reasons: m.reasons
                        .map((r) => (t.manualReasons as Record<string, string>)[r] ?? r)
                        .join(", "),
                    })}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {result.counts.error || result.counts.rejectedFields ? (
            <div className="flex flex-col gap-1">
              <div>
                <Button asChild variant="secondary">
                  <a href={data.errorReportUrl(batch.id)} download="bao-cao-loi-nhap.csv">
                    <Download className="size-5" aria-hidden />
                    {t.errorReport}
                  </a>
                </Button>
              </div>
              <p className="text-sm text-ink-muted">{t.errorReportHint}</p>
            </div>
          ) : null}
        </>
      ) : finished && !error ? (
        <p role="status" className="text-ink-muted">
          {vi.common.loading}
        </p>
      ) : null}

      {batch.canUndo && batch.undoDeadline ? (
        <div className="flex flex-col gap-1">
          <p className="text-sm text-ink-muted">
            {format(t.undoUntil, { date: formatDateTime(batch.undoDeadline) })}
          </p>
          <div>
            <Button variant="secondary" onClick={() => setUndoOpen(true)}>
              <Undo2 className="size-5" aria-hidden />
              {t.undo}
            </Button>
          </div>
        </div>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
        <Button asChild variant="ghost">
          <Link href="/hoc-sinh">{t.openList}</Link>
        </Button>
        <Button onClick={onNewImport} disabled={!finished}>
          {t.newImport}
        </Button>
      </div>
      <ConfirmDialog
        open={undoOpen}
        onOpenChange={setUndoOpen}
        title={t.undoTitle}
        description={t.undoBody}
        confirmLabel={t.undo}
        busyLabel={t.undoing}
        variant="danger"
        busy={undoing}
        error={undoError}
        onConfirm={undo}
      />
    </Card>
  );
}
