"use client";

import { StudentErrorState } from "../student-error";
import { Lock, Plus, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert, EmptyState, PageSkeleton } from "@/components/ui/feedback";
import { CheckboxField, SelectField, TextAreaField } from "@/components/ui/field";
import { formatDate } from "@/lib/format";
import { toApiError } from "@/lib/forms";
import { useLoader } from "@/lib/use-loader";
import { useCurrentSession } from "@/components/shell/session-gate";
import { format, vi } from "@/messages/vi";
import { type ExternalDetail, recordsApi } from "./api";
import { ExternalCreateForm } from "./external-create";

const t = vi.students.records.external;
type Reason = keyof typeof t.reasons;
const STATUS_TONE = {
  unverified: "warning",
  verified: "success",
  unverifiable: "neutral",
  superseded: "neutral",
} as const;

/**
 * Tab "Hồ sơ khám" (T097, FR-031 → FR-033c, FQ-2, FQ-7). Metadata list + summary of verified records ("Theo [cơ sở],
 * ngày …"); content only through "mở có lý do" (30 minutes, logged — the reason never creates the right: the server
 * decides); verification by a second person; sharing a recommendation needs the faithful-text confirmation.
 */
export function ExternalRecordsTab({ studentId }: { studentId: string }) {
  const { state, retry, reload } = useLoader(() => recordsApi.listExternal(studentId));
  const [detail, setDetail] = useState<ExternalDetail | null>(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [reason, setReason] = useState<Reason>("verify_record");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // The button follows the role permission; the server re-checks S3M, consent M2 and the branch scope.
  const canCreate = useCurrentSession().session.permissions.includes("s3.create");

  if (state.status === "loading") return <PageSkeleton />;
  if (state.status === "error") return <StudentErrorState message={state.message} onRetry={retry} />;
  const list = state.data;
  const access = list.sensitiveAccess;

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(toApiError(e).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const show = (id: string) => run(async () => setDetail(await recordsApi.getExternal(id)));

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-muted">{t.intro}</p>
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {creating ? (
        <ExternalCreateForm
          studentId={studentId}
          onCancel={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            setNotice(t.created);
            void reload();
          }}
        />
      ) : canCreate ? (
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => {
            setNotice(null);
            setCreating(true);
          }}
        >
          <Plus aria-hidden className="size-4" /> {t.add}
        </Button>
      ) : null}
      {list.summary.length ? (
        <section className="rounded-card border border-line bg-surface p-4 shadow-card">
          <h2 className="font-semibold">{t.summaryTitle}</h2>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {list.summary.map((s) => (
              <li key={s.assessmentId}>
                {t.recordTypes[s.recordType]} —{" "}
                {format(t.summaryLine, { facility: s.facilityName, date: formatDate(s.examinedOn) })}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {access?.active ? (
        <Alert tone="info">
          <span className="flex flex-wrap items-center gap-3">
            {format(t.openUntil, {
              time: access.expiresAt ? new Date(access.expiresAt).toLocaleTimeString("vi-VN") : "",
            })}
            <Button
              variant="secondary"
              onClick={() =>
                run(async () => (await recordsApi.closeAccess(studentId), setDetail(null), reload()))
              }
            >
              {t.close}
            </Button>
          </span>
        </Alert>
      ) : access?.canOpen ? (
        <Button variant="secondary" className="self-start" onClick={() => setOpenDialog(true)}>
          <Lock aria-hidden className="size-4" /> {t.open}
        </Button>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {list.items.length === 0 ? (
        <EmptyState title={t.empty} />
      ) : (
        <ul className="flex flex-col gap-2">
          {list.items.map((a) => (
            <li
              key={a.id}
              className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4 sm:flex-row sm:items-center"
            >
              <div className="flex-1">
                <p className="font-medium">
                  {t.recordTypes[a.recordType]} · {a.facilityName}
                </p>
                <p className="text-sm text-ink-muted">
                  {t.examinedOn}: {formatDate(a.examinedOn)}
                </p>
              </div>
              <Badge tone={STATUS_TONE[a.verificationStatus]}>{t.statuses[a.verificationStatus]}</Badge>
              <Button variant="secondary" onClick={() => show(a.id)} disabled={busy}>
                {t.view}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {detail ? <Detail detail={detail} onChanged={async () => (await reload(), show(detail.id))} /> : null}
      <ConfirmDialog
        open={openDialog}
        onOpenChange={setOpenDialog}
        title={t.openTitle}
        description={t.openBody}
        confirmLabel={t.open}
        busy={busy}
        error={error}
        onConfirm={() =>
          void run(() => recordsApi.openAccess(studentId, { reasonCode: reason, note })).then(async (ok) => {
            if (ok) {
              setOpenDialog(false);
              setNote("");
              await reload();
            }
          })
        }
      >
        <SelectField
          label={t.reason}
          value={reason}
          onChange={(e) => setReason(e.target.value as Reason)}
          options={(Object.keys(t.reasons) as Reason[]).map((k) => ({ value: k, label: t.reasons[k] }))}
        />
        <TextAreaField
          label={t.reasonNote}
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
        />
      </ConfirmDialog>
    </div>
  );
}

function Detail({ detail, onChanged }: { detail: ExternalDetail; onChanged: () => Promise<unknown> }) {
  const [text, setText] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "danger" | "success"; text: string } | null>(null);
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ tone: "success", text: vi.students.records.saved });
      await onChanged();
    } catch (e) {
      setMsg({ tone: "danger", text: toApiError(e).message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label={detail.facilityName}
      className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-card"
    >
      <h2 className="font-semibold">
        {format(t.summaryLine, { facility: detail.facilityName, date: formatDate(detail.examinedOn) })}
      </h2>
      {detail.content ? (
        <dl className="flex flex-col gap-2 text-sm">
          <dt className="font-semibold">{t.verbatim}</dt>
          <dd className="whitespace-pre-wrap">{detail.content.verbatimResult}</dd>
          {detail.content.recommendationsOriginal ? (
            <>
              <dt className="font-semibold">{t.recommendations}</dt>
              <dd className="whitespace-pre-wrap">{detail.content.recommendationsOriginal}</dd>
            </>
          ) : null}
        </dl>
      ) : (
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <Lock aria-hidden className="size-4" /> {t.locked}
        </p>
      )}
      {detail.canVerify && detail.verificationStatus === "unverified" ? (
        <Button
          className="self-start"
          loading={busy}
          onClick={() => act(() => recordsApi.verifyExternal(detail.id))}
        >
          <ShieldCheck aria-hidden className="size-4" /> {t.verify}
        </Button>
      ) : null}
      {detail.canShareRecommendation && detail.verificationStatus === "verified" ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void act(() =>
              recordsApi.shareRecommendation(detail.id, {
                text,
                sourceVersion: detail.version,
                confirmFaithful: confirm,
              }),
            );
          }}
        >
          <TextAreaField
            label={t.shareText}
            value={text}
            maxLength={1000}
            onChange={(e) => setText(e.target.value)}
          />
          <CheckboxField
            label={t.shareConfirm}
            checked={confirm}
            onChange={(e) => setConfirm(e.target.checked)}
          />
          <Button type="submit" className="self-start" loading={busy} disabled={!text.trim()}>
            {t.share}
          </Button>
        </form>
      ) : null}
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
    </section>
  );
}
