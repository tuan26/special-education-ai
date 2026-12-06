"use client";

import { AlertCircle, CheckCircle2, Copy, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState, type RefObject } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/feedback";
import { SelectField, TextField } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { toApiError } from "@/lib/forms";
import { format, vi } from "@/messages/vi";
import { Card } from "./card";
import { useImportData, type Batch, type Decision, type Row, type RowStatus } from "./import-data";

const t = vi.students.import;
type Filter = "all" | RowStatus;
const FILTERS: Filter[] = ["all", "error", "duplicate", "warning", "valid"];
const TONE: Record<RowStatus, "success" | "warning" | "danger" | "neutral"> = {
  valid: "success",
  warning: "warning",
  error: "danger",
  duplicate: "neutral",
};

/** Step 4: preview with counts, filters, cell fixes, duplicate decisions, rejected fields (no values), confirm. */
export function PreviewStep({
  batch,
  headingRef,
  onBatch,
  onCancelled,
  onConfirmed,
  onRemap,
}: {
  batch: Batch;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onBatch: (b: Batch) => void;
  onCancelled: () => void;
  onConfirmed: (b: Batch) => void;
  onRemap: () => void;
}) {
  const data = useImportData();
  const [filter, setFilter] = useState<Filter>("all");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [dialog, setDialog] = useState<"confirm" | "cancel" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [decided, setDecided] = useState<Record<number, Decision>>({});

  const load = useCallback(
    async (cursor: string | null) => {
      const page = await data.listRows(batch.id, { status: filter === "all" ? undefined : filter, cursor });
      setRows((old) => (cursor && old ? [...old, ...page.items] : page.items));
      setNext(page.nextCursor);
    },
    [data, batch.id, filter],
  );

  useEffect(() => {
    setRows(null);
    setLoadError(null);
    load(null).catch((e: unknown) => setLoadError(toApiError(e).message));
  }, [load]);

  const refreshBatch = async () => onBatch(await data.getBatch(batch.id));
  const replaceRow = (r: Row) =>
    setRows((old) => old?.map((x) => (x.rowNumber === r.rowNumber ? r : x)) ?? null);

  const c = batch.counts;
  const extra = Object.values(decided).filter((d) => d !== "skip").length;
  const importable = c.valid + c.warning + extra;

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const fresh = await data.getBatch(batch.id);
      onConfirmed(await data.confirm(batch.id, fresh.version));
    } catch (e) {
      const api = toApiError(e);
      setError(api.code === "branch_locked" ? t.branchLocked : api.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      await data.cancel(batch.id);
      setDialog(null);
      onCancelled();
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold outline-none">
        {t.previewTitle}
      </h2>
      {batch.previousImport ? (
        <Alert tone="info" title={t.sameFileTitle}>
          {format(t.sameFileBody, { date: formatDate(batch.previousImport.completedAt) })}
        </Alert>
      ) : null}
      <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <Count icon={CheckCircle2} tone="text-success" value={c.valid} label={t.rowStatus.valid} />
        <Count icon={TriangleAlert} tone="text-warning" value={c.warning} label={t.rowStatus.warning} />
        <Count icon={Copy} tone="text-brand" value={c.duplicate} label={t.rowStatus.duplicate} />
        <Count icon={AlertCircle} tone="text-danger" value={c.error} label={t.rowStatus.error} />
      </div>
      <p>
        {format(t.previewSummary, {
          total: batch.rowCount,
          ok: c.valid,
          warning: c.warning,
          duplicate: c.duplicate,
          error: c.error,
        })}
      </p>
      {c.rejectedFields ? (
        <Alert tone="warning" title={format(t.rejectedSummary, { count: c.rejectedFields })}>
          {t.rejectedHint}
        </Alert>
      ) : null}

      <SelectField
        label={t.filterLabel}
        value={filter}
        onChange={(e) => setFilter(e.target.value as Filter)}
        options={FILTERS.map((f) => ({ value: f, label: t.filters[f] }))}
      />
      {loadError ? <Alert tone="danger">{loadError}</Alert> : null}
      {rows === null && !loadError ? (
        <p role="status" className="text-ink-muted">
          {vi.common.loading}
        </p>
      ) : null}
      {rows && rows.length === 0 ? <p className="text-ink-muted">{t.noRows}</p> : null}
      {rows && rows.length ? (
        <ul className="flex flex-col gap-2">
          {rows.map((r) => (
            <PreviewRow
              key={r.rowNumber}
              row={r}
              onEdit={() => setEditing(r)}
              onDecide={async (decision, target) => {
                const updated = await data.decideRow(batch.id, r.rowNumber, decision, target);
                replaceRow(updated);
                setDecided((d) => ({ ...d, [r.rowNumber]: decision }));
                await refreshBatch();
              }}
            />
          ))}
        </ul>
      ) : null}
      {next ? (
        <div>
          <Button
            variant="secondary"
            loading={loadingMore}
            onClick={async () => {
              setLoadingMore(true);
              await load(next).catch((e: unknown) => setLoadError(toApiError(e).message));
              setLoadingMore(false);
            }}
          >
            {t.loadMore}
          </Button>
        </div>
      ) : null}

      {error && !dialog ? <Alert tone="danger">{error}</Alert> : null}
      {importable === 0 ? <Alert tone="info">{t.confirmNothing}</Alert> : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-between">
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="ghost" onClick={() => setDialog("cancel")}>
            {t.cancelBatch}
          </Button>
          <Button type="button" variant="ghost" onClick={onRemap}>
            {vi.common.back}
          </Button>
        </div>
        <Button type="button" disabled={importable === 0} onClick={() => setDialog("confirm")}>
          {format(t.confirmImport, { count: importable })}
        </Button>
      </div>

      <ConfirmDialog
        open={dialog === "confirm"}
        onOpenChange={(o) => setDialog(o ? "confirm" : null)}
        title={t.confirmTitle}
        description={format(t.confirmBody, { count: importable })}
        confirmLabel={format(t.confirmImport, { count: importable })}
        busy={busy}
        error={dialog === "confirm" ? error : null}
        onConfirm={confirm}
      />
      <ConfirmDialog
        open={dialog === "cancel"}
        onOpenChange={(o) => setDialog(o ? "cancel" : null)}
        title={t.cancelTitle}
        description={t.cancelBody}
        confirmLabel={t.cancelBatch}
        variant="danger"
        busy={busy}
        error={dialog === "cancel" ? error : null}
        onConfirm={cancel}
      />
      <FixDialog
        row={editing}
        onClose={() => setEditing(null)}
        onSave={async (values) => {
          const updated = await data.editRow(batch.id, editing!.rowNumber, values);
          replaceRow(updated);
          await refreshBatch();
          setEditing(null);
        }}
      />
    </Card>
  );
}

function Count({
  icon: Icon,
  tone,
  value,
  label,
}: {
  icon: typeof CheckCircle2;
  tone: string;
  value: number;
  label: string;
}) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-control border border-line p-2">
      <Icon className={cn("size-5", tone)} aria-hidden />
      <span className="text-xl font-bold">{value}</span>
      <span className="text-xs text-ink-muted">{label}</span>
    </div>
  );
}

function PreviewRow({
  row,
  onEdit,
  onDecide,
}: {
  row: Row;
  onEdit: () => void;
  onDecide: (d: Decision, target?: string) => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const name = row.cells?.["0"] ?? "";
  const options = [
    { value: "skip", label: t.decisions.skip },
    { value: "create_new", label: t.decisions.create_new },
    ...row.duplicateCandidates
      .filter((d) => d.kind === "existing" && d.inScope && d.studentId)
      .map((d) => ({
        value: `fill_empty:${d.studentId}`,
        label: `${t.decisions.fill_empty} (${d.studentCode ?? ""})`,
      })),
  ];
  const current =
    row.decision === "fill_empty" && row.targetStudentId
      ? `fill_empty:${row.targetStudentId}`
      : (row.decision ?? "skip");

  return (
    <li
      className={cn(
        "flex flex-col gap-1.5 rounded-control border p-3",
        row.status === "error"
          ? "border-danger/40"
          : row.status === "warning"
            ? "border-warning/40"
            : "border-line",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 font-medium break-words">
          <span className="text-ink-muted">{format(t.row, { row: row.rowNumber })}</span>
          {name ? ` · ${name}` : ""}
        </span>
        <Badge tone={TONE[row.status]}>{t.rowStatus[row.status]}</Badge>
      </div>
      {row.issues.map((i, k) => (
        <p
          key={`${i.code}-${i.column}-${k}`}
          className={cn("text-sm", i.severity === "error" && "text-danger")}
        >
          {i.columnHeader ? format(t.issueAt, { column: i.columnHeader, message: i.messageVi }) : i.messageVi}
        </p>
      ))}
      {row.hasFormula ? <p className="text-sm text-ink-muted">{t.formulaNote}</p> : null}
      {row.rejectedFields.map((f) => (
        <p key={`${f.column}-${f.field}`} className="text-sm">
          <span className="font-semibold">{format(t.notImported, { column: f.columnHeader ?? "" })}</span>:{" "}
          {t.rejectionReasons[f.reason]}
        </p>
      ))}
      {row.status === "duplicate" ? (
        <div className="flex flex-col gap-2">
          {row.duplicateCandidates.map((d, k) => (
            <p key={k} className="text-sm">
              {d.kind === "in_file"
                ? format(t.duplicateInFile, { row: d.rowNumber ?? "" })
                : d.inScope
                  ? format(t.duplicateWith, { code: d.studentCode ?? "", branch: d.branchName ?? "" })
                  : t.duplicateOutOfScope}
            </p>
          ))}
          <SelectField
            label={format(t.decisionLabel, { row: row.rowNumber })}
            hint={t.decisionHint}
            value={current}
            disabled={saving}
            onChange={async (e) => {
              const [d, target] = e.target.value.split(":") as [Decision, string | undefined];
              setSaving(true);
              setError(null);
              try {
                await onDecide(d, target);
              } catch (err) {
                setError(toApiError(err).fieldErrors[0]?.message ?? toApiError(err).message);
              } finally {
                setSaving(false);
              }
            }}
            options={options}
          />
        </div>
      ) : null}
      {row.status === "error" && row.cells ? (
        <div>
          <Button variant="secondary" onClick={onEdit}>
            {format(t.fixRow, { row: row.rowNumber })}
          </Button>
        </div>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </li>
  );
}

function FixDialog({
  row,
  onClose,
  onSave,
}: {
  row: Row | null;
  onClose: () => void;
  onSave: (values: Record<string, string>) => Promise<void>;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [shown, setShown] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (row && row !== shown) {
    setShown(row);
    setError(null);
    const cols = [
      ...new Set(row.issues.filter((i) => i.severity === "error" && i.column !== null).map((i) => i.column!)),
    ];
    setValues(Object.fromEntries(cols.map((col) => [String(col), row.cells?.[String(col)] ?? ""])));
  }
  if (!shown) return null;
  const headerOf = (col: string) => shown.issues.find((i) => String(i.column) === col)?.columnHeader ?? col;

  return (
    <ConfirmDialog
      open={row !== null}
      onOpenChange={(o) => (o ? undefined : onClose())}
      title={format(t.fixTitle, { row: shown.rowNumber })}
      description={t.fixBody}
      confirmLabel={t.saveFix}
      busy={busy}
      error={error}
      onConfirm={async () => {
        setBusy(true);
        setError(null);
        try {
          await onSave(values);
        } catch (e) {
          const api = toApiError(e);
          setError(api.fieldErrors[0]?.message ?? api.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {Object.keys(values).map((col) => (
        <TextField
          key={col}
          label={headerOf(col)}
          value={values[col] ?? ""}
          maxLength={1000}
          onChange={(e) => setValues({ ...values, [col]: e.target.value })}
        />
      ))}
    </ConfirmDialog>
  );
}
