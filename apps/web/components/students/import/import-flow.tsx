"use client";

import { Download, FileUp, Lock } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { useCurrentSession } from "@/components/shell/session-gate";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState } from "@/components/ui/feedback";
import { SelectField, TextField } from "@/components/ui/field";
import { isApiError } from "@/lib/api/errors";
import { cn } from "@/lib/cn";
import { toApiError } from "@/lib/forms";
import { format, vi } from "@/messages/vi";
import {
  pollUntil,
  useImportData,
  type Batch,
  type DateFormat,
  type Field,
  type S2Field,
  type SourceCode,
  type Suggestion,
} from "./import-data";
import { PrototypeNotice } from "../prototype-notice";
import { Card } from "./card";
import { PreviewStep } from "./import-preview";
import { ResultStep } from "./import-result";

const t = vi.students.import;
const MAX_BYTES = 10 * 1024 * 1024;
const REQUIRED: Field[] = [
  "student.fullName",
  "student.dateOfBirth",
  "enrollment.branch",
  "enrollment.startsOn",
];
const SOURCES = Object.keys(t.sources) as SourceCode[];
const FINISHED = new Set(["completed", "partially_completed", "failed", "cancelled", "undone"]);

/** Message for an upload refusal: the server sends the machine code in `errors[0].message` (FR-055). */
export function uploadErrorMessage(error: unknown): string {
  const e = toApiError(error);
  if (e.code === "file_rejected") {
    const code = e.fieldErrors.find((f) => f.path === "file")?.message;
    return (code && (t.rejected as Record<string, string>)[code]) || e.message;
  }
  return e.fieldErrors[0]?.message ?? e.message;
}

/**
 * Excel import in 5 steps (T136, FR-056 → FR-063a): upload (+ template) → sheet → column mapping → preview with
 * cell fixes, duplicate decisions and rejected fields with plain reasons → confirm → result with undo. Mobile first;
 * every step has loading / empty / error / success states. FQ-3: a field rejected for lack of consent shows only
 * row + column + reason, never the value.
 */
export function ImportFlow() {
  const { session } = useCurrentSession();
  const data = useImportData();
  const [step, setStep] = useState(0);
  const [batch, setBatch] = useState<Batch | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (step > 0) headingRef.current?.focus();
  }, [step]);

  // Permission-aware (contracts/permissions-002.md `import.run`); the server re-checks every request.
  if (!session.activeRole || !session.permissions.includes("import.run"))
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-5">
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <EmptyState icon={Lock} title={t.noPermissionTitle} body={t.noPermissionBody} />
      </div>
    );
  const role = session.activeRole;

  function restart() {
    setBatch(null);
    setStep(0);
  }

  async function afterUpload(b: Batch) {
    setBatch(b);
    if (b.status === "failed") return;
    if (b.fileFormat === "xlsx") {
      const sheets = await data.listSheets(b.id).catch(() => null);
      if (sheets && sheets.sheets.length > 1) return setStep(1);
    }
    setStep(2);
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <p className="text-sm font-medium text-ink-muted">
          {format(t.stepOf, { step: step + 1, total: t.steps.length })}: {t.steps[step]}
        </p>
        <ol className="flex gap-1.5" aria-hidden>
          {t.steps.map((label, i) => (
            <li key={label} className={cn("h-1.5 flex-1 rounded-full", i <= step ? "bg-brand" : "bg-line")} />
          ))}
        </ol>
      </div>
      <PrototypeNotice />

      {step === 0 ? (
        <UploadStep onUploaded={afterUpload} failed={batch?.status === "failed" ? batch : null} />
      ) : null}
      {step === 1 && batch ? (
        <SheetStep
          batch={batch}
          headingRef={headingRef}
          onBack={restart}
          onDone={(b) => {
            setBatch(b);
            setStep(2);
          }}
        />
      ) : null}
      {step === 2 && batch ? (
        <MappingStep
          batch={batch}
          role={role}
          headingRef={headingRef}
          onBack={restart}
          onDone={(b) => {
            setBatch(b);
            setStep(b.status === "failed" ? 0 : 3);
          }}
        />
      ) : null}
      {step === 3 && batch ? (
        <PreviewStep
          batch={batch}
          headingRef={headingRef}
          onBatch={setBatch}
          onCancelled={restart}
          onConfirmed={(b) => {
            setBatch(b);
            setStep(4);
          }}
          onRemap={() => setStep(2)}
        />
      ) : null}
      {step === 4 && batch ? (
        <ResultStep
          batch={batch}
          headingRef={headingRef}
          finished={FINISHED.has(batch.status)}
          onBatch={setBatch}
          onNewImport={restart}
        />
      ) : null}
    </div>
  );
}

function UploadStep({
  onUploaded,
  failed,
}: {
  onUploaded: (b: Batch) => Promise<void>;
  failed: Batch | null;
}) {
  const data = useImportData();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();
  const [phase, setPhase] = useState<"idle" | "uploading" | "scanning">("idle");
  const [error, setError] = useState<string | null>(null);
  const fileId = useId();

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!file) return setFileError(t.chooseFile);
    if (!/\.(xlsx|csv)$/i.test(file.name)) return setFileError(t.fileType);
    if (file.size > MAX_BYTES) return setFileError(t.fileTooBig);
    setFileError(undefined);
    setPhase("uploading");
    try {
      const { batchId } = await data.upload(file);
      setPhase("scanning");
      const b = await pollUntil(
        () => data.getBatch(batchId),
        (x) => x.status !== "checking",
      );
      await onUploaded(b);
    } catch (e) {
      const message = uploadErrorMessage(e);
      if (isApiError(e) && e.code === "file_rejected") setFileError(message);
      else setError(message);
    } finally {
      setPhase("idle");
    }
  }

  return (
    <>
      <Card>
        <h2 className="text-lg font-semibold">{t.templateTitle}</h2>
        <p className="text-ink-muted">{t.templateBody}</p>
        <div>
          <Button asChild variant="secondary">
            <a href={data.templateUrl()} download="mau-nhap-danh-sach-tre.xlsx">
              <Download className="size-5" aria-hidden />
              {t.downloadTemplate}
            </a>
          </Button>
        </div>
      </Card>
      <Card onSubmit={submit}>
        <h2 className="text-lg font-semibold">{t.uploadTitle}</h2>
        {failed ? (
          <Alert tone="danger" title={t.failedTitle}>
            {failed.failureMessage}
          </Alert>
        ) : null}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={fileId} className="text-sm font-semibold">
            {t.fileLabel}
          </label>
          <p id={`${fileId}-hint`} className="text-sm text-ink-muted">
            {t.uploadHint}
          </p>
          <input
            id={fileId}
            type="file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            aria-describedby={`${fileId}-hint${fileError ? ` ${fileId}-error` : ""}`}
            aria-invalid={fileError ? true : undefined}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="min-h-12 w-full rounded-control border border-dashed border-line-strong bg-canvas p-3 text-base file:mr-3 file:min-h-10 file:rounded-control file:border-0 file:bg-brand file:px-4 file:font-semibold file:text-on-brand"
          />
          {fileError ? (
            <p id={`${fileId}-error`} className="text-sm font-medium text-danger">
              {fileError}
            </p>
          ) : null}
        </div>
        {phase === "scanning" ? (
          <p role="status" className="text-sm text-ink-muted">
            {t.scanning}
          </p>
        ) : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button type="submit" loading={phase !== "idle"} loadingText={t.uploading}>
            <FileUp className="size-5" aria-hidden />
            {vi.common.continue}
          </Button>
        </div>
      </Card>
    </>
  );
}

interface StepProps {
  batch: Batch;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onBack: () => void;
  onDone: (b: Batch) => void;
}

function SheetStep({ batch, headingRef, onBack, onDone }: StepProps) {
  const data = useImportData();
  const [sheets, setSheets] = useState<string[] | null>(null);
  const [sheet, setSheet] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    data.listSheets(batch.id).then(
      (s) => {
        setSheets(s.sheets);
        setSheet(s.selected ?? s.sheets[0] ?? "");
      },
      (e: unknown) => setError(toApiError(e).message),
    );
  }, [data, batch.id]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone(sheet && sheet !== batch.sheetName ? await data.selectSheet(batch.id, sheet) : batch);
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card onSubmit={submit}>
      <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold outline-none">
        {t.sheetTitle}
      </h2>
      {sheets === null && !error ? <p role="status">{vi.common.loading}</p> : null}
      {sheets && sheets.length ? (
        <SelectField
          label={t.sheetLabel}
          value={sheet}
          onChange={(e) => setSheet(e.target.value)}
          options={sheets.map((s) => ({ value: s, label: s }))}
        />
      ) : null}
      {sheets && !sheets.length ? <p className="text-ink-muted">{t.sheetCsv}</p> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button type="button" variant="ghost" onClick={onBack}>
          {vi.common.back}
        </Button>
        <Button type="submit" loading={busy} disabled={!sheets}>
          {vi.common.continue}
        </Button>
      </div>
    </Card>
  );
}

function MappingStep({ batch, role, headingRef, onBack, onDone }: StepProps & { role: string }) {
  const data = useImportData();
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [mapping, setMapping] = useState<Record<number, Field | null>>({});
  const [dateFormat, setDateFormat] = useState<DateFormat>("dmy");
  const [sources, setSources] = useState<Partial<Record<S2Field, SourceCode>>>({});
  const [templateName, setTemplateName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    data.suggestion(batch.id).then(
      (s) => {
        setSuggestion(s);
        setDateFormat(s.dateFormat);
        setMapping(Object.fromEntries(s.columns.map((c) => [c.index, c.forbidden ? null : c.suggested])));
      },
      (e: unknown) => setLoadError(toApiError(e).message),
    );
  }, [data, batch.id]);

  if (loadError) return <Alert tone="danger">{loadError}</Alert>;
  if (!suggestion)
    return (
      <p role="status" className="text-ink-muted">
        {vi.common.loading}
      </p>
    );
  const s = suggestion;
  const chosen = Object.values(mapping).filter((f): f is Field => !!f);
  const missing = REQUIRED.filter((f) => !chosen.includes(f));
  const repeated = chosen.some((f, i) => chosen.indexOf(f) !== i);
  const s2Mapped = [...new Set(chosen.filter((f): f is S2Field => f.startsWith("profile.")))];
  const labelOf = (f: Field) => s.fields.find((x) => x.field === f)?.label ?? f;
  const allowed = s.fields.filter((f) => f.allowed && !(role === "admin_staff" && f.s2));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (missing.length) return setError(t.mappingMissing);
    if (repeated) return setError(t.mappingDuplicate);
    const noSource = s2Mapped.find((f) => !sources[f]);
    if (noSource) return setError(format(t.sourceRequired, { field: labelOf(noSource) }));
    setError(null);
    setBusy(true);
    try {
      await data.confirmMapping(batch.id, {
        mapping: s.columns.map((c) => ({ index: c.index, field: mapping[c.index] ?? null })),
        dateFormat,
        s2SourceCodes: Object.fromEntries(s2Mapped.map((f) => [f, sources[f]!])),
        ...(templateName.trim() ? { saveAsTemplate: templateName.trim() } : {}),
      });
      onDone(
        await pollUntil(
          () => data.getBatch(batch.id),
          (b) => b.status !== "checking",
        ),
      );
    } catch (e) {
      const api = toApiError(e);
      setError(api.fieldErrors.map((f) => f.message).join(" ") || api.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card onSubmit={submit}>
      <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold outline-none">
        {t.mappingTitle}
      </h2>
      <p className="text-ink-muted">{t.mappingBody}</p>
      {batch.hasExternalLinks ? <Alert tone="info">{t.externalLinks}</Alert> : null}
      <ul className="flex flex-col divide-y divide-line">
        {s.columns.map((col) => (
          <li key={col.index} className="grid gap-2 py-3 sm:grid-cols-2 sm:items-end">
            <span className="font-semibold break-words">“{col.header}”</span>
            {col.forbidden ? (
              <p className="text-sm font-medium text-danger">{t.forbiddenColumn}</p>
            ) : (
              <SelectField
                label={format(t.mapColumn, { column: col.header })}
                className="[&>label]:sr-only"
                value={mapping[col.index] ?? ""}
                onChange={(e) =>
                  setMapping({ ...mapping, [col.index]: (e.target.value || null) as Field | null })
                }
                options={[
                  { value: "", label: t.skipColumn },
                  ...allowed.map((f) => ({
                    value: f.field,
                    label: `${f.label}${REQUIRED.includes(f.field as Field) ? ` (${t.required})` : ""}`,
                  })),
                ]}
              />
            )}
          </li>
        ))}
      </ul>
      <SelectField
        label={t.dateFormat}
        value={dateFormat}
        onChange={(e) => setDateFormat(e.target.value as DateFormat)}
        options={(Object.keys(t.dateFormats) as DateFormat[]).map((f) => ({
          value: f,
          label: t.dateFormats[f],
        }))}
      />
      {s2Mapped.length ? (
        <fieldset className="flex flex-col gap-3 rounded-control border border-line p-3">
          <legend className="px-1 font-semibold">{t.sourceTitle}</legend>
          <p className="text-sm text-ink-muted">{t.sourceHint}</p>
          {s2Mapped.map((f) => (
            <SelectField
              key={f}
              label={format(t.sourceLabel, { field: labelOf(f) })}
              value={sources[f] ?? ""}
              onChange={(e) => setSources({ ...sources, [f]: (e.target.value || undefined) as SourceCode })}
              options={[
                { value: "", label: t.chooseSource },
                ...SOURCES.map((code) => ({ value: code, label: t.sources[code] })),
              ]}
            />
          ))}
        </fieldset>
      ) : null}
      <TextField
        label={t.saveTemplate}
        value={templateName}
        maxLength={100}
        onChange={(e) => setTemplateName(e.target.value)}
      />
      {missing.length ? <Alert tone="warning">{t.mappingMissing}</Alert> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button type="button" variant="ghost" onClick={onBack}>
          {vi.common.back}
        </Button>
        <Button type="submit" loading={busy} loadingText={t.checking}>
          {t.checkRows}
        </Button>
      </div>
    </Card>
  );
}
