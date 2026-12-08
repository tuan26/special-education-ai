"use client";

import { ArrowLeft, CheckCircle2, GitMerge } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useReauth } from "@/components/shell/reauth";
import { Button } from "@/components/ui/button";
import { Alert, PageSkeleton } from "@/components/ui/feedback";
import { CheckboxField, SelectField, TextField } from "@/components/ui/field";
import { formatDate } from "@/lib/format";
import { isReauthCancelled, toApiError } from "@/lib/forms";
import type { MergeInput, MergePreview, StudentDetail, StudentListItem } from "@/lib/students/types";
import { useStudentData } from "@/lib/students/use-student-data";
import { format, vi } from "@/messages/vi";
import { viMerge as m } from "@/messages/vi-merge";
import { PrototypeNotice } from "../prototype-notice";
import { StudentChip } from "../student-chip";
import { StudentErrorState } from "../student-error";

type Reason = MergeInput["reason"];
type Field = MergePreview["fields"][number];
const REASONS: Reason[] = ["duplicate_profile", "duplicate_import", "other"];
const domains = vi.students.specialist.domains as Record<string, string>;

/** Human label of a compared field (no internal names on screen). */
export function fieldLabel(field: string): string {
  if (field.startsWith("domain.")) {
    const code = field.slice("domain.".length);
    return format(m.domainField, { name: domains[code] ?? code.toLowerCase() });
  }
  return m.fields[field] ?? field;
}

/** Display text of a value: dates in Vietnamese format, gender in words, empty / hidden explained. */
export function fieldValue(field: string, value: string | null, state?: Field["state"]): string {
  if (value === null) return field.startsWith("domain.") && state !== "same" ? m.hiddenValue : m.empty;
  if (field === "date_of_birth")
    return value.length === 7 ? value.split("-").reverse().join("/") : formatDate(value);
  if (field === "gender") return m.gender[value] ?? value;
  return value;
}

/** What the merge request will carry: conflicts chosen, fills unticked (FR-006a). */
export function mergeRequest(
  p: Pick<MergePreview, "fields" | "previewToken" | "kept">,
  choices: Record<string, "kept" | "merged">,
  skip: ReadonlySet<string>,
  reason: Reason,
): { missing: string[]; body: MergeInput } {
  const conflicts = p.fields.filter((f) => f.state === "conflict").map((f) => f.field);
  return {
    missing: conflicts.filter((f) => !choices[f]),
    body: {
      mergeIntoId: p.kept.id,
      reason,
      previewToken: p.previewToken,
      choices: Object.fromEntries(conflicts.filter((f) => choices[f]).map((f) => [f, choices[f]!])),
      skipFill: p.fields.filter((f) => f.state === "fill" && skip.has(f.field)).map((f) => f.field),
    },
  };
}

/**
 * "Gộp hồ sơ trùng" (T196, FR-006, FR-006a, founder D-40): 3 short steps on one page — pick the duplicate and which
 * profile is kept, an easy preview (different / missing / same, history to move, things to review), then confirm with
 * re-authentication. Every rule is enforced by the server; this screen only explains and collects the choices.
 */
export function MergeScreen({ studentId }: { studentId: string }) {
  const data = useStudentData();
  const withReauth = useReauth();
  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<StudentListItem[] | null>(null);
  const [otherId, setOtherId] = useState("");
  const [keepCurrent, setKeepCurrent] = useState(true);
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [choices, setChoices] = useState<Record<string, "kept" | "merged">>({});
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState<Reason>("duplicate_profile");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [done, setDone] = useState<MergePreview | null>(null);

  useEffect(() => {
    data.getStudent(studentId).then(setStudent, (e: unknown) => setLoadError(toApiError(e).message));
  }, [data, studentId]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return setResults(null);
    let alive = true;
    const t = setTimeout(() => {
      data.search({ q: term }).then(
        (r) =>
          alive && setResults(r.items.filter((s) => s.id !== studentId && s.status !== "merged").slice(0, 8)),
        () => alive && setResults([]),
      );
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [data, q, studentId]);

  if (loadError) return <StudentErrorState message={loadError} />;
  if (!student) return <PageSkeleton />;

  const other = results?.find((s) => s.id === otherId);
  const sourceId = keepCurrent ? otherId : studentId;
  const keptId = keepCurrent ? studentId : otherId;

  async function loadPreview(event?: FormEvent) {
    event?.preventDefault();
    setError(null);
    setStale(false);
    if (!otherId) return setError(m.pickOther);
    setBusy(true);
    try {
      const p = await data.mergePreview(sourceId, keptId);
      setPreview(p);
      setChoices({});
      setSkip(new Set());
      setStep(1);
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  const request = preview ? mergeRequest(preview, choices, skip, reason) : null;

  function toConfirm() {
    if (!request) return;
    setError(null);
    if (request.missing.length) return setError(format(m.missingChoices, { count: request.missing.length }));
    setStep(2);
  }

  async function submit() {
    if (!preview || !request || request.missing.length) return;
    setBusy(true);
    setError(null);
    try {
      await withReauth(() => data.merge(preview.merged.id, request.body));
      setDone(preview);
    } catch (e) {
      if (isReauthCancelled(e)) return;
      const err = toApiError(e);
      setStale(err.code === "merge_preview_stale");
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Link
        href={`/hoc-sinh/${studentId}`}
        className="-my-2 inline-flex min-h-12 w-fit items-center gap-2 text-sm font-semibold text-brand hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {m.back}
      </Link>
      <header className="flex flex-col gap-2">
        <h1 className="flex items-center gap-2 text-xl font-bold">
          <GitMerge className="size-6 text-brand" aria-hidden />
          {m.title}
        </h1>
        <p className="text-ink-muted">{m.intro}</p>
        <Stepper step={step} />
      </header>

      {done ? (
        <section className="flex flex-col gap-3 rounded-card border border-success/40 bg-success-soft p-4">
          <p className="flex items-start gap-2 font-semibold" role="status">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
            {format(m.done, { merged: done.merged.studentCode, kept: done.kept.studentCode })}
          </p>
          <Button asChild>
            <Link href={`/hoc-sinh/${done.kept.id}`}>{m.openKept}</Link>
          </Button>
        </section>
      ) : step === 0 ? (
        <form className="flex flex-col gap-4" onSubmit={(e) => void loadPreview(e)} noValidate>
          <section className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4">
            <h2 className="text-sm font-semibold text-ink-muted">{m.current}</h2>
            <StudentChip student={student} />
            <p className="text-sm text-ink-muted">
              {format(m.profileLine, {
                code: student.studentCode,
                branch: student.branchName,
                status: vi.students.enrollment[student.status],
              })}
            </p>
          </section>
          <TextField
            label={m.searchLabel}
            hint={m.searchHint}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoComplete="off"
          />
          {results && !results.length ? <p className="text-sm text-ink-muted">{m.noResult}</p> : null}
          {results?.length ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-semibold">{m.candidatesLabel}</legend>
              {results.map((s) => (
                <label
                  key={s.id}
                  className="flex min-h-12 cursor-pointer items-start gap-3 rounded-control border border-line bg-surface p-3 has-[:checked]:border-brand"
                >
                  <input
                    type="radio"
                    name="merge-other"
                    className="mt-1 size-5 shrink-0"
                    checked={otherId === s.id}
                    onChange={() => setOtherId(s.id)}
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-semibold break-words">{s.fullName}</span>
                    <span className="text-sm text-ink-muted">
                      {format(m.profileLine, {
                        code: s.studentCode,
                        branch: s.branchName,
                        status: vi.students.enrollment[s.status],
                      })}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
          ) : null}
          {other ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-semibold">{m.keptLabel}</legend>
              <p className="text-sm text-ink-muted">{m.keptHint}</p>
              {[
                { keep: true, s: student },
                { keep: false, s: other },
              ].map(({ keep, s }) => (
                <label
                  key={s.id}
                  className="flex min-h-12 cursor-pointer items-center gap-3 rounded-control border border-line bg-surface p-3 has-[:checked]:border-brand"
                >
                  <input
                    type="radio"
                    name="merge-kept"
                    className="size-5 shrink-0"
                    checked={keepCurrent === keep}
                    onChange={() => setKeepCurrent(keep)}
                  />
                  <span className="break-words">
                    {m.keepThis}: <strong>{s.fullName}</strong> ({s.studentCode})
                  </span>
                </label>
              ))}
            </fieldset>
          ) : null}
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Button type="submit" loading={busy} disabled={!otherId} className="sm:w-fit">
            {m.preview}
          </Button>
        </form>
      ) : preview && step === 1 ? (
        <PreviewStep
          preview={preview}
          choices={choices}
          onChoose={(f, v) => setChoices((c) => ({ ...c, [f]: v }))}
          skip={skip}
          onToggleFill={(f, on) =>
            setSkip((cur) => {
              const next = new Set(cur);
              if (on) next.delete(f);
              else next.add(f);
              return next;
            })
          }
          error={error}
          onBack={() => setStep(0)}
          onNext={toConfirm}
        />
      ) : preview && request ? (
        <section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-card">
          <h2 className="font-semibold">{m.confirmTitle}</h2>
          <p>
            {format(m.confirmIntro, {
              merged: `${preview.merged.fullName} (${preview.merged.studentCode})`,
              kept: `${preview.kept.fullName} (${preview.kept.studentCode})`,
            })}
          </p>
          <ReviewList preview={preview} request={request.body} />
          <SelectField
            label={m.reasonLabel}
            value={reason}
            onChange={(e) => setReason(e.target.value as Reason)}
            options={REASONS.map((r) => ({ value: r, label: m.reasons[r] }))}
          />
          <Alert tone="warning">{m.warning}</Alert>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <div className="flex flex-col gap-2 sm:flex-row">
            {stale ? (
              <Button onClick={() => void loadPreview()} loading={busy}>
                {m.previewAgain}
              </Button>
            ) : (
              <Button variant="danger" onClick={() => void submit()} loading={busy}>
                {m.submit}
              </Button>
            )}
            <Button variant="secondary" onClick={() => setStep(1)} disabled={busy}>
              {m.backToPreview}
            </Button>
          </div>
        </section>
      ) : null}
      <PrototypeNotice />
    </div>
  );
}

function Stepper({ step }: { step: number }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-semibold text-ink-muted">
        {format(m.stepOf, { step: step + 1, total: m.steps.length })}: {m.steps[step]}
      </p>
      <ol className="flex gap-2" aria-hidden>
        {m.steps.map((label, i) => (
          <li key={label} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-brand" : "bg-line"}`} />
        ))}
      </ol>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4 shadow-card">
      <h2 className="font-semibold">{title}</h2>
      {hint ? <p className="text-sm text-ink-muted">{hint}</p> : null}
      {children}
    </section>
  );
}

function PreviewStep({
  preview: p,
  choices,
  onChoose,
  skip,
  onToggleFill,
  error,
  onBack,
  onNext,
}: {
  preview: MergePreview;
  choices: Record<string, "kept" | "merged">;
  onChoose: (field: string, v: "kept" | "merged") => void;
  skip: ReadonlySet<string>;
  onToggleFill: (field: string, on: boolean) => void;
  error: string | null;
  onBack: () => void;
  onNext: () => void;
}) {
  const by = (s: Field["state"]) => p.fields.filter((f) => f.state === s);
  const conflicts = by("conflict");
  const fills = by("fill");
  const same = by("same");
  const keptOnly = by("kept");
  const history = Object.entries(p.history).filter(([k, n]) => n > 0 && m.history[k]);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          { title: m.keptTitle, s: p.kept },
          { title: m.mergedTitle, s: p.merged },
        ].map(({ title, s }) => (
          <section key={s.id} className="rounded-card border border-line bg-surface p-4">
            <h2 className="text-sm font-semibold text-ink-muted">{title}</h2>
            <p className="font-semibold break-words">{s.fullName}</p>
            <p className="text-sm text-ink-muted">
              {format(m.profileLine, {
                code: s.studentCode,
                branch: s.branchName,
                status: vi.students.enrollment[s.status as keyof typeof vi.students.enrollment] ?? "",
              })}
            </p>
          </section>
        ))}
      </div>

      {conflicts.length ? (
        <Section title={m.conflictTitle} hint={m.conflictHint}>
          {conflicts.map((f) => (
            <fieldset
              key={f.field}
              className="flex flex-col gap-2 border-t border-line pt-3 first:border-0 first:pt-0"
            >
              <legend className="mb-1 font-semibold">{fieldLabel(f.field)}</legend>
              {(["kept", "merged"] as const).map((side) => (
                <label
                  key={side}
                  className="flex min-h-12 cursor-pointer items-start gap-3 rounded-control border border-line p-3 has-[:checked]:border-brand"
                >
                  <input
                    type="radio"
                    name={`choice-${f.field}`}
                    className="mt-0.5 size-5 shrink-0"
                    checked={choices[f.field] === side}
                    onChange={() => onChoose(f.field, side)}
                  />
                  <span className="break-words">
                    {format(side === "kept" ? m.fromKept : m.fromMerged, {
                      value: fieldValue(f.field, side === "kept" ? f.keptValue : f.mergedValue, f.state),
                    })}
                  </span>
                </label>
              ))}
            </fieldset>
          ))}
        </Section>
      ) : null}

      {fills.length ? (
        <Section title={m.fillTitle} hint={m.fillHint}>
          {fills.map((f) => (
            <CheckboxField
              key={f.field}
              label={`${fieldLabel(f.field)}: ${fieldValue(f.field, f.mergedValue, f.state)}`}
              checked={!skip.has(f.field)}
              onChange={(e) => onToggleFill(f.field, e.target.checked)}
            />
          ))}
        </Section>
      ) : null}

      {same.length || keptOnly.length ? (
        <Section title={m.sameTitle}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            {same.map((f) => (
              <ValueRow key={f.field} f={f} value={f.keptValue} />
            ))}
          </dl>
          {keptOnly.length ? (
            <>
              <h3 className="mt-2 text-sm font-semibold text-ink-muted">{m.keptOnlyTitle}</h3>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                {keptOnly.map((f) => (
                  <ValueRow key={f.field} f={f} value={f.keptValue} />
                ))}
              </dl>
            </>
          ) : null}
        </Section>
      ) : null}

      <Section title={m.historyTitle}>
        {history.length ? (
          <ul className="flex flex-col gap-1 text-sm">
            {history.map(([k, n]) => (
              <li key={k} className="flex justify-between gap-3">
                <span>{m.history[k]}</span>
                <strong>{n}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">{m.historyNone}</p>
        )}
      </Section>

      <Section title={m.reviewTitle}>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
          {p.guardians.map((g) => (
            <li key={g.relationshipId}>
              {format(g.outcome === "merge" ? m.guardianMerge : m.guardianMove, {
                name: g.guardianName ?? m.someone,
              })}
              {g.verificationLowered ? ` ${m.guardianLowered}` : ""}
              {g.restrictionKept ? ` ${m.guardianRestricted}` : ""}
            </li>
          ))}
          <li>{p.consentRecords ? format(m.consentKept, { count: p.consentRecords }) : m.consentNone}</li>
          {p.assignments.map((a) => (
            <li key={a.assignmentId}>
              {format(m.assignment[a.outcome], {
                name: a.memberName ?? m.someone,
                role: (vi.students.careRole as Record<string, string>)[a.careRole] ?? "",
              })}
            </li>
          ))}
        </ul>
      </Section>

      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button onClick={onNext}>{m.next}</Button>
        <Button variant="secondary" onClick={onBack}>
          {m.prev}
        </Button>
      </div>
    </div>
  );
}

function ValueRow({ f, value }: { f: Field; value: string | null }) {
  return (
    <>
      <dt className="text-ink-muted">{fieldLabel(f.field)}</dt>
      <dd className="break-words">{fieldValue(f.field, value, f.state)}</dd>
    </>
  );
}

function ReviewList({ preview, request }: { preview: MergePreview; request: MergeInput }) {
  const taken = [
    ...Object.entries(request.choices)
      .filter(([, v]) => v === "merged")
      .map(([f]) => f),
    ...preview.fields
      .filter((f) => f.state === "fill" && !request.skipFill.includes(f.field))
      .map((f) => f.field),
  ];
  const valueOf = (field: string) => {
    const f = preview.fields.find((x) => x.field === field);
    return fieldValue(field, f?.mergedValue ?? null, f?.state);
  };
  return (
    <div className="flex flex-col gap-2 text-sm">
      {taken.length ? (
        <>
          <h3 className="font-semibold">{m.takeList}</h3>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {taken.map((f) => (
              <li key={f} className="break-words">
                {fieldLabel(f)}: {valueOf(f)}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>{m.nothingTaken}</p>
      )}
      {request.skipFill.length ? (
        <>
          <h3 className="font-semibold">{m.skipList}</h3>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {request.skipFill.map((f) => (
              <li key={f}>{fieldLabel(f)}</li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
