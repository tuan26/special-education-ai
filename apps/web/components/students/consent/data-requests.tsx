"use client";

import { StudentErrorState } from "../student-error";
import { ClipboardList, ExternalLink, UserCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SyntheticLabel } from "@/components/students/synthetic-label";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert, EmptyState, Skeleton } from "@/components/ui/feedback";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { formatDate } from "@/lib/format";
import { toApiError } from "@/lib/forms";
import type { GuardianRelationship } from "@/lib/students/types";
import { useLoader } from "@/lib/use-loader";
import { format } from "@/messages/vi";
import { viConsent as c } from "@/messages/vi-consent";
import { consentApi, type DataRequest } from "./api";

const d = c.dsr;
type Filter = "worklist" | "open" | "mine" | "closed";
const DUE_TONE = { overdue: "danger", due_soon: "warning", ok: "neutral", closed: "neutral" } as const;
const today = () => new Date().toISOString().slice(0, 10);

const queryOf = (f: Filter, warningDays: number, studentId?: string) => ({
  ...(f === "worklist" ? { status: "open", dueWithinDays: warningDays } : {}),
  ...(f === "open" ? { status: "open" } : {}),
  ...(f === "mine" ? { status: "open", assignee: "me" } : {}),
  ...(f === "closed" ? { status: "closed" } : {}),
  ...(studentId ? { studentId } : {}),
});

/**
 * "Sổ yêu cầu dữ liệu" (T083, FR-018a, SC-015): worklist of requests due within the warning window or overdue, filters,
 * assignment, "requester verified", start processing, and the close dialog (completed / rejected with a reason).
 * Admin staff can see and record; only owner / branch manager (`canProcess`) change or close.
 */
export function DataRequestRegister({ studentId }: { studentId?: string }) {
  const [filter, setFilter] = useState<Filter>("worklist");
  const [warningDays, setWarningDays] = useState(7);
  const { state, reload, retry } = useLoader(async () => {
    const out = await consentApi.listDataRequests(queryOf(filter, warningDays, studentId));
    if (out.warningDays !== warningDays && filter === "worklist") {
      setWarningDays(out.warningDays);
      return consentApi.listDataRequests(queryOf(filter, out.warningDays, studentId));
    }
    return out;
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [closing, setClosing] = useState<DataRequest | null>(null);

  const choose = (f: Filter) => {
    setFilter(f);
    setNotice(null);
  };
  // Reload whenever the filter changes (useLoader keeps the latest loader in a ref; the first load runs on mount).
  const mounted = useRef(false);
  useEffect(() => {
    if (mounted.current) retry();
    mounted.current = true;
  }, [filter, retry]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <ClipboardList className="size-6" aria-hidden />
          {d.title}
        </h1>
        <p className="text-ink-muted">{d.intro}</p>
      </div>

      {/* Wraps onto several lines on narrow screens (360 px) instead of being cut off (Lane H, h). */}
      <div role="group" aria-label={d.title} className="flex flex-wrap gap-2">
        {(Object.keys(d.filter) as Filter[]).map((f) => (
          <Button
            key={f}
            variant={filter === f ? "primary" : "secondary"}
            aria-pressed={filter === f}
            onClick={() => choose(f)}
            className="max-w-full text-left whitespace-normal"
          >
            {format(d.filter[f], { days: warningDays })}
          </Button>
        ))}
      </div>

      {notice ? <Alert tone="success">{notice}</Alert> : null}

      {state.status === "loading" ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      ) : state.status === "error" ? (
        <StudentErrorState message={state.message} onRetry={retry} />
      ) : (
        <>
          {!state.data.canProcess ? <Alert tone="info">{d.readOnly}</Alert> : null}
          {!state.data.items.length ? (
            <EmptyState
              icon={ClipboardList}
              title={filter === "worklist" ? d.emptyWorklist : d.empty}
              body={d.intro}
            />
          ) : (
            <ul className="grid gap-3 lg:grid-cols-2">
              {state.data.items.map((r) => (
                <RequestCard
                  key={r.id}
                  r={r}
                  canProcess={state.data.canProcess}
                  onSaved={(msg) => {
                    setNotice(msg);
                    void reload();
                  }}
                  onClose={() => setClosing(r)}
                />
              ))}
            </ul>
          )}
        </>
      )}

      {closing ? (
        <CloseDialog
          r={closing}
          onCancel={() => setClosing(null)}
          onDone={() => {
            setClosing(null);
            setNotice(d.closed);
            void reload();
          }}
        />
      ) : null}
    </div>
  );
}

function RequestCard({
  r,
  canProcess,
  onSaved,
  onClose,
}: {
  r: DataRequest;
  canProcess: boolean;
  onSaved: (msg: string) => void;
  onClose: () => void;
}) {
  const closed = r.dueState === "closed";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assignees, setAssignees] = useState<{ userId: string; displayName: string }[] | null>(null);
  const [assignee, setAssignee] = useState(r.assigneeUserId ?? "");
  const [runbookStep, setRunbookStep] = useState(r.runbookStep ?? "");

  async function update(body: Parameters<typeof consentApi.updateDataRequest>[1]) {
    setBusy(true);
    setError(null);
    try {
      await consentApi.updateDataRequest(r.id, body);
      onSaved(d.saved);
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  async function loadAssignees() {
    try {
      setAssignees(await consentApi.listAssignees(r.id));
    } catch (e) {
      setError(toApiError(e).message);
    }
  }

  return (
    <li className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-semibold break-words">{d.type[r.requestType]}</h2>
          <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
            <span className="break-words">{r.studentName}</span>
            {r.isSynthetic ? <SyntheticLabel /> : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone={DUE_TONE[r.dueState]}>{d.due[r.dueState]}</Badge>
          <Badge tone={closed ? "neutral" : "info"}>{d.status[r.status]}</Badge>
        </div>
      </div>

      <dl className="grid gap-1 text-sm">
        <dd>{format(d.dueOn, { date: formatDate(r.dueOn) })}</dd>
        <dd className="text-ink-muted">
          {format(d.receivedOn, { date: formatDate(r.receivedOn) })} · {d.channel[r.channel]}
        </dd>
        {r.requesterName ? <dd>{format(d.requester, { name: r.requesterName })}</dd> : null}
        {r.relatedPurposeCode ? (
          <dd>{format(d.purpose, { purpose: c.purpose[r.relatedPurposeCode] })}</dd>
        ) : null}
        <dd>
          {d.assignee}: {r.assigneeName ?? d.unassigned}
        </dd>
        {r.runbookStep ? (
          <dd>
            {d.runbook}: {r.runbookStep}
          </dd>
        ) : null}
        {closed && r.resolutionNote ? <dd className="text-ink-muted">{r.resolutionNote}</dd> : null}
      </dl>

      {!r.requesterVerified && r.requestType !== "withdrawal_followup" && !closed ? (
        <p role="note" className="rounded-control bg-warning-soft p-3 text-sm font-semibold">
          {d.requesterUnverified}
        </p>
      ) : null}

      {error ? <Alert tone="danger">{error}</Alert> : null}

      {canProcess && !closed ? (
        <div className="flex flex-col gap-3 border-t border-line pt-3">
          {assignees ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <SelectField
                label={d.assignee}
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
                options={[
                  { value: "", label: d.unassigned },
                  ...assignees.map((a) => ({ value: a.userId, label: a.displayName })),
                ]}
                className="flex-1"
              />
              <Button
                variant="secondary"
                loading={busy}
                onClick={() => void update({ assigneeUserId: assignee || null, version: r.version })}
              >
                {d.assign}
              </Button>
            </div>
          ) : (
            <Button variant="secondary" onClick={() => void loadAssignees()}>
              <UserCheck className="size-5" aria-hidden />
              {d.assign}
            </Button>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <TextField
              label={d.runbook}
              hint={d.runbookHint}
              maxLength={12}
              value={runbookStep}
              onChange={(e) => setRunbookStep(e.target.value.toUpperCase())}
              className="flex-1"
            />
            <Button
              variant="secondary"
              loading={busy}
              onClick={() => void update({ runbookStep: runbookStep.trim() || null, version: r.version })}
            >
              {d.save}
            </Button>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {!r.requesterVerified ? (
              <Button
                variant="secondary"
                loading={busy}
                onClick={() => void update({ requesterVerified: true, status: "new", version: r.version })}
              >
                {d.markVerified}
              </Button>
            ) : null}
            {r.status !== "in_progress" ? (
              <Button
                disabled={!r.requesterVerified}
                loading={busy}
                onClick={() => void update({ status: "in_progress", version: r.version })}
              >
                {d.startProcessing}
              </Button>
            ) : null}
            <Button variant="danger" onClick={onClose}>
              {d.close}
            </Button>
          </div>
        </div>
      ) : null}

      <Link
        href={`/hoc-sinh/${r.studentId}?tab=nguoi-giam-ho`}
        className="inline-flex min-h-12 items-center gap-1 text-sm font-semibold text-brand underline-offset-4 hover:underline"
      >
        <ExternalLink className="size-4" aria-hidden />
        {d.openStudent}
      </Link>
    </li>
  );
}

function CloseDialog({ r, onCancel, onDone }: { r: DataRequest; onCancel: () => void; onDone: () => void }) {
  const [outcome, setOutcome] = useState<"completed" | "rejected">(
    r.requesterVerified ? "completed" : "rejected",
  );
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    if (note.trim().length < 3) return setError(d.resolutionRequired);
    setBusy(true);
    try {
      await consentApi.closeDataRequest(r.id, { outcome, resolutionNote: note.trim(), version: r.version });
      onDone();
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => (!o ? onCancel() : undefined)}
      title={d.closeTitle}
      description={d.closeBody}
      confirmLabel={d.close}
      variant="danger"
      busy={busy}
      error={error}
      onConfirm={() => void submit()}
    >
      <SelectField
        label={d.outcome}
        value={outcome}
        onChange={(e) => setOutcome(e.target.value as "completed" | "rejected")}
        options={[
          ...(r.requesterVerified ? [{ value: "completed", label: d.completed }] : []),
          { value: "rejected", label: d.rejected },
        ]}
      />
      <TextAreaField
        label={d.resolution}
        maxLength={1000}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
    </ConfirmDialog>
  );
}

/** "Ghi nhận yêu cầu dữ liệu" from a child's guardians tab (the requester must be a guardian of this child). */
export function NewDataRequestDialog({
  studentId,
  relationships,
  onClose,
  onDone,
}: {
  studentId: string;
  relationships: GuardianRelationship[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [type, setType] = useState<"access" | "rectification" | "export" | "erasure">("access");
  const [relationshipId, setRelationshipId] = useState(relationships[0]?.id ?? "");
  const [channel, setChannel] = useState<"in_person" | "paper" | "phone" | "email">("in_person");
  const [receivedOn, setReceivedOn] = useState(today());
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      await consentApi.createDataRequest({
        studentId,
        type,
        requesterRelationshipId: relationshipId,
        channel,
        receivedOn,
        requesterVerified: verified,
      });
      onDone();
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => (!o ? onClose() : undefined)}
      title={d.newTitle}
      description={d.intro}
      confirmLabel={d.newSubmit}
      busy={busy}
      error={error}
      onConfirm={() => void submit()}
    >
      <SelectField
        label={d.newType}
        value={type}
        onChange={(e) => setType(e.target.value as typeof type)}
        options={(["access", "rectification", "export", "erasure"] as const).map((t) => ({
          value: t,
          label: d.type[t],
        }))}
      />
      <SelectField
        label={d.newRequester}
        value={relationshipId}
        onChange={(e) => setRelationshipId(e.target.value)}
        options={relationships.map((r) => ({ value: r.id, label: r.guardian.fullName }))}
      />
      <SelectField
        label={d.newChannel}
        value={channel}
        onChange={(e) => setChannel(e.target.value as typeof channel)}
        options={(["in_person", "paper", "phone", "email"] as const).map((ch) => ({
          value: ch,
          label: d.channel[ch],
        }))}
      />
      <TextField
        label={d.newReceivedOn}
        type="date"
        max={today()}
        value={receivedOn}
        onChange={(e) => setReceivedOn(e.target.value)}
      />
      <CheckboxField
        label={d.newVerified}
        checked={verified}
        onChange={(e) => setVerified(e.target.checked)}
      />
    </ConfirmDialog>
  );
}
