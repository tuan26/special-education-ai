"use client";

import { StudentErrorState } from "../student-error";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState, PageSkeleton } from "@/components/ui/feedback";
import { SelectField, TextField } from "@/components/ui/field";
import { formatDate } from "@/lib/format";
import { toApiError } from "@/lib/forms";
import { useLoader } from "@/lib/use-loader";
import { format, vi } from "@/messages/vi";
import { SourceBadge } from "../source-badge";
import { type Timeline, recordsApi } from "./api";

const t = vi.students.records.timeline;
const domains = vi.students.specialist.domains;
type Group = keyof typeof t.groups;
const GROUP_TYPES: Record<Exclude<Group, "all">, string[]> = {
  profile: ["student.profile.updated", "student.profile.family_updated"],
  milestone: ["student.milestone.recorded", "student.milestone.revised"],
  assessment: [
    "student.assessment.added",
    "student.assessment.verified",
    "student.assessment.corrected",
    "student.assessment.superseded",
  ],
  document: ["student.document.added", "student.work.added", "student.health_document.added"],
  enrollment: [
    "student.profile.created",
    "student.enrollment.started",
    "student.enrollment.status_changed",
    "student.branch.transferred",
    "student.profile.merged",
    "student.assignment.started",
    "student.assignment.ended",
  ],
  consent: ["student.consent.recorded", "student.consent.withdrawn"],
};

/**
 * Tab "Lịch sử" (T141, FR-045 → FR-049): events the viewer may see (the server hides the rest entirely — no title,
 * no count), ordered by the date they happened with the recorded date shown; filters by type, period and domain;
 * quick milestone for assigned staff (one sentence, source "Giáo viên quan sát").
 */
export function HistoryTab({ studentId, canAddMilestone }: { studentId: string; canAddMilestone: boolean }) {
  const [filter, setFilter] = useState({ group: "all" as Group, from: "", to: "", domainCode: "" });
  const applied = useRef(filter);
  const [more, setMore] = useState<Timeline["items"]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const query = (f: typeof filter, c?: string) => ({
    ...(f.group !== "all" ? { types: GROUP_TYPES[f.group].join(",") } : {}),
    ...(f.from ? { from: f.from } : {}),
    ...(f.to ? { to: f.to } : {}),
    ...(f.domainCode ? { domainCode: f.domainCode } : {}),
    ...(c ? { cursor: c } : {}),
  });
  const { state, retry, reload } = useLoader(async () => {
    const page = await recordsApi.timeline(studentId, query(applied.current));
    setMore([]);
    setCursor(page.nextCursor);
    return page;
  });
  const [milestone, setMilestone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state.status === "loading") return <PageSkeleton />;
  if (state.status === "error") return <StudentErrorState message={state.message} onRetry={retry} />;
  const items = [...state.data.items, ...more];

  return (
    <div className="flex flex-col gap-4">
      {canAddMilestone ? (
        <form
          className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            recordsApi
              .addItem(studentId, {
                kind: "milestone",
                content: milestone.trim(),
                sourceCode: "N3_TEACHER_OBSERVATION",
                occurredOn: new Date().toISOString().slice(0, 10),
              })
              .then(async () => {
                setMilestone("");
                await reload();
              })
              .catch((err: unknown) => setError(toApiError(err).message))
              .finally(() => setBusy(false));
          }}
        >
          <TextField
            className="flex-1"
            label={t.milestone}
            value={milestone}
            maxLength={200}
            onChange={(e) => setMilestone(e.target.value)}
          />
          <Button type="submit" loading={busy} disabled={!milestone.trim()}>
            {t.addMilestone}
          </Button>
        </form>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <form
        className="grid gap-2 sm:grid-cols-5 sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          applied.current = filter;
          void reload();
        }}
      >
        <SelectField
          label={t.filterType}
          value={filter.group}
          onChange={(e) => setFilter({ ...filter, group: e.target.value as Group })}
          options={(Object.keys(t.groups) as Group[]).map((g) => ({ value: g, label: t.groups[g] }))}
        />
        <TextField
          label={t.filterFrom}
          type="date"
          value={filter.from}
          onChange={(e) => setFilter({ ...filter, from: e.target.value })}
        />
        <TextField
          label={t.filterTo}
          type="date"
          value={filter.to}
          onChange={(e) => setFilter({ ...filter, to: e.target.value })}
        />
        <SelectField
          label={t.filterDomain}
          value={filter.domainCode}
          onChange={(e) => setFilter({ ...filter, domainCode: e.target.value })}
          options={[
            { value: "", label: vi.common.all },
            ...Object.entries(domains).map(([k, v]) => ({ value: k, label: v })),
          ]}
        />
        <Button type="submit" variant="secondary">
          {t.apply}
        </Button>
      </form>
      {items.length === 0 ? (
        <EmptyState title={t.empty} />
      ) : (
        <ol className="flex flex-col gap-2 border-l-2 border-line pl-4">
          {items.map((e) => (
            <li key={e.id} className="flex flex-col gap-1">
              <p className="text-sm font-semibold">{formatDate(e.occurredOn)}</p>
              <p>{(t.types as Record<string, string>)[e.type] ?? t.other}</p>
              {e.milestoneText ? <p className="text-sm">“{e.milestoneText}”</p> : null}
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                <SourceBadge code={e.source} />
                {e.domainCode && e.domainCode in domains ? (
                  <span>{domains[e.domainCode as keyof typeof domains]}</span>
                ) : null}
                {e.actorName ? <span>{e.actorName}</span> : null}
                <span>{format(t.recordedAt, { date: formatDate(e.recordedAt) })}</span>
              </div>
            </li>
          ))}
        </ol>
      )}
      {cursor ? (
        <Button
          variant="secondary"
          className="self-start"
          onClick={async () => {
            const page = await recordsApi.timeline(studentId, query(applied.current, cursor));
            setMore((m) => [...m, ...page.items]);
            setCursor(page.nextCursor);
          }}
        >
          {vi.common.loadMore}
        </Button>
      ) : null}
    </div>
  );
}
