"use client";

import { StudentErrorState } from "../student-error";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, PageSkeleton } from "@/components/ui/feedback";
import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { formatDate } from "@/lib/format";
import { toApiError } from "@/lib/forms";
import { useLoader } from "@/lib/use-loader";
import { vi } from "@/messages/vi";
import { type DevProfile, recordsApi } from "./api";

const r = vi.students.records;
const t = r.development;
const domainName = vi.students.specialist.domains;
const STATES = ["has_data", "unknown", "not_assessed", "no_data"] as const;
const SOURCES = [
  "N2_EDUCATIONAL_ASSESSMENT",
  "N3_TEACHER_OBSERVATION",
  "N4_PARENT_REPORTED",
  "N5_SPECIALIST_JUDGEMENT",
] as const;
const TONE = { has_data: "success", unknown: "warning", not_assessed: "info", no_data: "neutral" } as const;
type Domain = DevProfile["domains"][number];

/**
 * Tab "Đánh giá phát triển" (T111, FR-038, FR-038a, FR-041 → FR-043): 9 domains with an explicit state ("Chưa có
 * thông tin" by default), source on every entry, edit by the lead specialist only (server-enforced, `canEdit` only
 * hides the button); prior educational assessments; a reserved place for the centre's intake assessment (004).
 */
export function DevelopmentTab({ studentId }: { studentId: string }) {
  const profile = useLoader(() => recordsApi.getDevelopment(studentId));
  const prior = useLoader(() => recordsApi.listPrior(studentId));
  const [editing, setEditing] = useState<string | null>(null);

  if (profile.state.status === "loading") return <PageSkeleton />;
  if (profile.state.status === "error")
    return <StudentErrorState message={profile.state.message} onRetry={profile.retry} />;
  const { domains, canEdit } = profile.state.data;

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{t.title}</h2>
        <p className="text-sm text-ink-muted">{t.intro}</p>
        <ul className="grid gap-2 lg:grid-cols-2">
          {domains.map((d) => (
            <li
              key={d.domainCode}
              className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4"
            >
              <div className="flex items-center gap-2">
                <h3 className="flex-1 font-medium">{domainName[d.domainCode]}</h3>
                <Badge tone={TONE[d.dataState]}>{vi.students.dataState[d.dataState]}</Badge>
              </div>
              {d.currentDescription ? <p className="text-sm">{d.currentDescription}</p> : null}
              {d.doesWell ? (
                <p className="text-sm">
                  <span className="font-semibold">{t.doesWell}: </span>
                  {d.doesWell}
                </p>
              ) : null}
              {d.difficulties ? (
                <p className="text-sm">
                  <span className="font-semibold">{t.difficulties}: </span>
                  {d.difficulties}
                </p>
              ) : null}
              {d.sourceCode ? (
                <p className="text-xs text-ink-muted">
                  {vi.students.sourcePrefix} {vi.students.source[d.sourceCode]}
                  {d.recordedOn ? ` · ${formatDate(d.recordedOn)}` : ""}
                </p>
              ) : null}
              {canEdit && editing !== d.domainCode ? (
                <Button variant="secondary" className="self-start" onClick={() => setEditing(d.domainCode)}>
                  {t.edit}
                </Button>
              ) : null}
              {editing === d.domainCode ? (
                <DomainForm
                  studentId={studentId}
                  domain={d}
                  onDone={async () => {
                    setEditing(null);
                    await profile.reload();
                  }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{t.priorTitle}</h2>
        {prior.state.status === "ready" ? (
          <>
            {prior.state.data.items.length === 0 ? (
              <p className="text-sm text-ink-muted">{t.priorEmpty}</p>
            ) : null}
            <ul className="flex flex-col gap-2">
              {prior.state.data.items.map((p) => (
                <li key={p.id} className="rounded-card border border-line bg-surface p-4 text-sm">
                  <p className="font-medium">
                    {p.assessor} · {formatDate(p.assessedOn)}
                    {p.toolName ? ` · ${p.toolName}` : ""}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap">{p.summary}</p>
                  <p className="mt-1 text-xs text-ink-muted">
                    {vi.students.sourcePrefix} {vi.students.source[p.sourceCode]}
                    {p.correctedById ? ` · ${t.corrected}` : ""}
                  </p>
                </li>
              ))}
            </ul>
            {prior.state.data.canCreate ? <PriorForm studentId={studentId} onDone={prior.reload} /> : null}
          </>
        ) : prior.state.status === "error" ? (
          <Alert tone="warning">{prior.state.message}</Alert>
        ) : null}
        <p className="rounded-card border border-dashed border-line p-4 text-sm text-ink-muted">
          {t.intakeSoon}
        </p>
      </section>
    </div>
  );
}

function DomainForm({
  studentId,
  domain,
  onDone,
}: {
  studentId: string;
  domain: Domain;
  onDone: () => Promise<void>;
}) {
  const [v, setV] = useState({
    dataState: domain.dataState,
    currentDescription: domain.currentDescription ?? "",
    doesWell: domain.doesWell ?? "",
    difficulties: domain.difficulties ?? "",
    sourceCode: (domain.sourceCode && (SOURCES as readonly string[]).includes(domain.sourceCode)
      ? domain.sourceCode
      : "") as string,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setError(null);
    try {
      await recordsApi.updateDomain(studentId, domain.domainCode, {
        dataState: v.dataState,
        ...(v.currentDescription ? { currentDescription: v.currentDescription } : {}),
        ...(v.doesWell ? { doesWell: v.doesWell } : {}),
        ...(v.difficulties ? { difficulties: v.difficulties } : {}),
        ...(v.sourceCode ? { sourceCode: v.sourceCode as (typeof SOURCES)[number] } : {}),
        version: domain.version,
      });
      await onDone();
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <SelectField
        label={t.state}
        value={v.dataState}
        onChange={(e) => setV({ ...v, dataState: e.target.value as Domain["dataState"] })}
        options={STATES.map((s) => ({ value: s, label: vi.students.dataState[s] }))}
      />
      <TextAreaField
        label={t.current}
        value={v.currentDescription}
        maxLength={2000}
        onChange={(e) => setV({ ...v, currentDescription: e.target.value })}
      />
      <TextAreaField
        label={t.doesWell}
        value={v.doesWell}
        maxLength={1000}
        onChange={(e) => setV({ ...v, doesWell: e.target.value })}
      />
      <TextAreaField
        label={t.difficulties}
        value={v.difficulties}
        maxLength={1000}
        onChange={(e) => setV({ ...v, difficulties: e.target.value })}
      />
      <SelectField
        label={r.sourceLabel}
        value={v.sourceCode}
        onChange={(e) => setV({ ...v, sourceCode: e.target.value })}
        options={[
          { value: "", label: r.sourcePick },
          ...SOURCES.map((s) => ({ value: s, label: vi.students.source[s] })),
        ]}
      />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="flex gap-3">
        <Button type="submit" loading={busy}>
          {vi.common.save}
        </Button>
        <Button type="button" variant="secondary" onClick={() => void onDone()}>
          {vi.common.cancel}
        </Button>
      </div>
    </form>
  );
}

function PriorForm({ studentId, onDone }: { studentId: string; onDone: () => Promise<void> }) {
  const [v, setV] = useState({ assessor: "", assessedOn: "", toolName: "", summary: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        recordsApi
          .addPrior(studentId, {
            assessor: v.assessor,
            assessedOn: v.assessedOn,
            summary: v.summary,
            ...(v.toolName ? { toolName: v.toolName } : {}),
          })
          .then(async () => {
            setV({ assessor: "", assessedOn: "", toolName: "", summary: "" });
            await onDone();
          })
          .catch((err: unknown) => setError(toApiError(err).message))
          .finally(() => setBusy(false));
      }}
    >
      <h3 className="font-semibold">{t.priorAdd}</h3>
      <TextField
        label={t.assessor}
        value={v.assessor}
        onChange={(e) => setV({ ...v, assessor: e.target.value })}
        required
      />
      <TextField
        label={t.assessedOn}
        type="date"
        value={v.assessedOn}
        onChange={(e) => setV({ ...v, assessedOn: e.target.value })}
        required
      />
      <TextField
        label={t.toolName}
        value={v.toolName}
        onChange={(e) => setV({ ...v, toolName: e.target.value })}
      />
      <TextAreaField
        label={t.summary}
        value={v.summary}
        maxLength={4000}
        onChange={(e) => setV({ ...v, summary: e.target.value })}
        required
      />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Button type="submit" className="self-start" loading={busy}>
        {vi.common.save}
      </Button>
    </form>
  );
}
