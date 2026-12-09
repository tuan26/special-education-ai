"use client";

import { StudentErrorState } from "../student-error";
import {
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CircleSlash,
  FileSignature,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert, Skeleton } from "@/components/ui/feedback";
import { CheckboxField, SelectField, TextField } from "@/components/ui/field";
import { formatDate } from "@/lib/format";
import { toApiError } from "@/lib/forms";
import type { GuardianRelationship } from "@/lib/students/types";
import { useLoader } from "@/lib/use-loader";
import { format } from "@/messages/vi";
import { viConsent as c } from "@/messages/vi-consent";
import { consentApi, type FormVersion, type StudentConsents } from "./api";
import { NewDataRequestDialog } from "./data-requests";
import { usePermissions } from "./permissions";

export { usePermissions };

export const PURPOSES = [
  "M1_EDUCATION_RECORD",
  "M2_HEALTH_RECORD",
  "M3_CHILD_PHOTO",
  "M4_GUARDIAN_ONLINE_SHARING",
  "M5_AI_PROCESSING",
] as const;
export type Purpose = (typeof PURPOSES)[number];
type State = StudentConsents["states"][Purpose]["state"];
type Method = keyof typeof c.method;

const STATE_STYLE: Record<
  State,
  { tone: "success" | "danger" | "warning" | "neutral"; icon: typeof CircleCheck }
> = {
  granted: { tone: "success", icon: CircleCheck },
  refused: { tone: "danger", icon: CircleSlash },
  withdrawn: { tone: "danger", icon: CircleMinus },
  conflict: { tone: "warning", icon: TriangleAlert },
  none: { tone: "neutral", icon: CircleDashed },
};

const today = () => new Date().toISOString().slice(0, 10);

/** Relationships that may give consent (FR-016): active + consent authority + verified. */
export const canConsent = (r: GuardianRelationship) =>
  r.status === "active" && r.hasConsentAuthority && r.verificationStatus === "verified";

/** One badge per purpose, always with words + icon (colour is never the only signal). */
export function ConsentBadges({ states }: { states: StudentConsents["states"] }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2" aria-label={c.section.title}>
      {PURPOSES.map((p) => {
        const s = states[p]?.state ?? "none";
        const { tone, icon: Icon } = STATE_STYLE[s];
        return (
          <li
            key={p}
            className="flex items-center justify-between gap-2 rounded-control border border-line p-3"
          >
            <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
              <Icon className="size-5 shrink-0" aria-hidden />
              <span className="break-words">{c.purpose[p]}</span>
            </span>
            <Badge tone={tone}>{c.state[s]}</Badge>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Consent part of the "Người giám hộ" tab (T081, FR-016 → FR-020): badges per purpose, record a consent (one decision
 * per purpose, chosen verified guardian, form version labelled "MẪU — CHƯA DUYỆT PHÁP LÝ"), record a withdrawal after
 * stating its consequences, and the immutable history. Buttons only for roles holding `consent.record`.
 */
export function ConsentSection({
  studentId,
  relationships,
  refreshKey = 0,
}: {
  studentId: string;
  relationships: GuardianRelationship[];
  refreshKey?: number;
}) {
  const perms = usePermissions();
  const { state, reload, retry } = useLoader(() => consentApi.getConsents(studentId));
  const [dialog, setDialog] = useState<"record" | "withdraw" | "dsr" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const firstKey = useRef(refreshKey);
  useEffect(() => {
    if (refreshKey !== firstKey.current) void reload();
  }, [refreshKey, reload]);
  const verified = relationships.filter(canConsent);

  return (
    <section
      aria-labelledby="consent-title"
      className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h2 id="consent-title" className="flex items-center gap-2 text-lg font-semibold">
            <FileSignature className="size-5" aria-hidden />
            {c.section.title}
          </h2>
          <p className="text-sm text-ink-muted">{c.section.intro}</p>
        </div>
        <Badge tone="warning">{c.sampleLabel}</Badge>
      </div>

      {notice ? <Alert tone="success">{notice}</Alert> : null}

      {state.status === "loading" ? (
        <div className="grid gap-2 sm:grid-cols-2" aria-busy="true">
          {PURPOSES.map((p) => (
            <Skeleton key={p} className="h-12" />
          ))}
        </div>
      ) : state.status === "error" ? (
        <StudentErrorState message={state.message} onRetry={retry} />
      ) : (
        <>
          {PURPOSES.some((p) => state.data.states[p]?.state === "conflict") ? (
            <Alert tone="warning">{c.section.conflictWarning}</Alert>
          ) : null}
          <ConsentBadges states={state.data.states} />

          {perms.recordConsent ? (
            verified.length ? (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button onClick={() => setDialog("record")}>{c.section.record}</Button>
                <Button variant="secondary" onClick={() => setDialog("withdraw")}>
                  {c.section.withdraw}
                </Button>
              </div>
            ) : (
              <Alert tone="info">{c.section.noVerified}</Alert>
            )
          ) : (
            <p className="text-sm text-ink-muted">{c.section.noPermission}</p>
          )}
          {perms.recordDsr && relationships.some((r) => r.status !== "ended") ? (
            <Button variant="secondary" onClick={() => setDialog("dsr")}>
              {c.dsr.newOpen}
            </Button>
          ) : null}

          <History data={state.data} />

          {dialog === "record" ? (
            <RecordConsentDialog
              studentId={studentId}
              relationships={verified}
              onClose={() => setDialog(null)}
              onDone={() => {
                setDialog(null);
                setNotice(c.form.saved);
                void reload();
              }}
            />
          ) : null}
          {dialog === "dsr" ? (
            <NewDataRequestDialog
              studentId={studentId}
              relationships={relationships.filter((r) => r.status !== "ended")}
              onClose={() => setDialog(null)}
              onDone={() => {
                setDialog(null);
                setNotice(c.dsr.newDone);
              }}
            />
          ) : null}
          {dialog === "withdraw" ? (
            <WithdrawDialog
              studentId={studentId}
              relationships={verified}
              data={state.data}
              onClose={() => setDialog(null)}
              onDone={(deferred) => {
                setDialog(null);
                setNotice(deferred ? `${c.withdraw.done} ${c.withdraw.deferred}` : c.withdraw.done);
                void reload();
              }}
            />
          ) : null}
        </>
      )}
    </section>
  );
}

function History({ data }: { data: StudentConsents }) {
  if (!data.history.length) return <p className="text-sm text-ink-muted">{c.section.historyEmpty}</p>;
  return (
    <details className="rounded-control border border-line p-3">
      <summary className="min-h-12 cursor-pointer content-center font-semibold">
        {c.section.history} ({data.history.length})
      </summary>
      <ol className="mt-2 flex flex-col gap-3">
        {data.history.map((r) => (
          <li key={r.id} className="flex flex-col gap-1 border-t border-line pt-2 text-sm">
            <span className="font-medium">
              {r.guardianName ? format(c.section.by, { name: r.guardianName }) : null} · {c.method[r.method]}
            </span>
            <span className="text-ink-muted">
              {format(c.section.signedOn, { date: formatDate(r.signedOn) })} ·{" "}
              {format(c.section.recordedBy, { name: r.recordedByName ?? "", date: formatDate(r.createdAt) })}
              {r.formVersionLabel ? ` · ${format(c.section.formVersion, { label: r.formVersionLabel })}` : ""}
            </span>
            <ul className="flex flex-wrap gap-1.5">
              {r.items.map((i) => (
                <li key={i.purpose}>
                  <Badge tone={i.decision === "granted" ? "success" : "danger"}>
                    {c.purpose[i.purpose]}: {c.decision[i.decision]}
                  </Badge>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </details>
  );
}

/** Per-purpose decision rows (no "agree to everything"); shared by the record dialog and the intake flow. */
export function DecisionRows({
  value,
  onChange,
  purposes = PURPOSES,
}: {
  value: Partial<Record<Purpose, "granted" | "refused">>;
  onChange: (v: Partial<Record<Purpose, "granted" | "refused">>) => void;
  purposes?: readonly Purpose[];
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-semibold">{c.form.itemsLegend}</legend>
      <p className="text-sm text-ink-muted">{c.form.itemsHint}</p>
      {purposes.map((p) => (
        <SelectField
          key={p}
          label={c.purpose[p]}
          value={value[p] ?? ""}
          onChange={(e) => {
            const v = e.target.value as "granted" | "refused" | "";
            const next = { ...value };
            if (v) next[p] = v;
            else delete next[p];
            onChange(next);
          }}
          options={[
            { value: "", label: c.decision.skip },
            { value: "granted", label: c.decision.granted },
            { value: "refused", label: c.decision.refused },
          ]}
        />
      ))}
    </fieldset>
  );
}

/** Purposes covered by a form version (only those can be recorded with it). */
export const purposesOf = (f: FormVersion | undefined): Purpose[] =>
  f ? PURPOSES.filter((p) => f.purposeVersions.some((v) => v.code === p)) : [];

export function useFormVersions() {
  return useLoader(() => consentApi.listFormVersions());
}

function RecordConsentDialog({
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
  const forms = useFormVersions();
  const [relationshipId, setRelationshipId] = useState(relationships[0]?.id ?? "");
  const [formId, setFormId] = useState("");
  const [method, setMethod] = useState<Method>("paper_signed");
  const [signedOn, setSignedOn] = useState(today());
  const [note, setNote] = useState("");
  const [items, setItems] = useState<Partial<Record<Purpose, "granted" | "refused">>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const list = forms.state.status === "ready" ? forms.state.data : [];
  const current = list.find((f) => f.id === formId) ?? list.find((f) => !f.supersededAt) ?? list[0];

  async function submit() {
    setError(null);
    const entries = Object.entries(items) as [Purpose, "granted" | "refused"][];
    if (!current) return setError(c.form.noForm);
    if (!entries.length) return setError(c.form.atLeastOne);
    setBusy(true);
    try {
      await consentApi.recordConsent(studentId, {
        relationshipId,
        formVersionId: current.id,
        method,
        signedOn,
        items: entries.map(([purpose, decision]) => ({ purpose, decision })),
        ...(note.trim() ? { note: note.trim() } : {}),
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
      title={c.section.record}
      description={c.sampleHint}
      confirmLabel={c.form.submit}
      busy={busy}
      error={error}
      onConfirm={() => void submit()}
    >
      <SelectField
        label={c.form.guardian}
        hint={c.form.guardianHint}
        value={relationshipId}
        onChange={(e) => setRelationshipId(e.target.value)}
        options={relationships.map((r) => ({ value: r.id, label: r.guardian.fullName }))}
      />
      <FormVersionPicker forms={forms.state} current={current} onChange={setFormId} />
      <SelectField
        label={c.form.method}
        value={method}
        onChange={(e) => setMethod(e.target.value as Method)}
        options={(Object.keys(c.method) as Method[]).map((m) => ({ value: m, label: c.method[m] }))}
      />
      <TextField
        label={c.form.signedOn}
        type="date"
        max={today()}
        value={signedOn}
        onChange={(e) => setSignedOn(e.target.value)}
      />
      <DecisionRows value={items} onChange={setItems} purposes={purposesOf(current)} />
      <TextField label={c.form.note} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
    </ConfirmDialog>
  );
}

export function FormVersionPicker({
  forms,
  current,
  onChange,
}: {
  forms: ReturnType<typeof useFormVersions>["state"];
  current: FormVersion | undefined;
  onChange: (id: string) => void;
}) {
  if (forms.status === "loading") return <Skeleton className="h-12" />;
  if (forms.status === "error") return <Alert tone="danger">{forms.message}</Alert>;
  if (!forms.data.length) return <Alert tone="warning">{c.form.noForm}</Alert>;
  return (
    <div className="flex flex-col gap-1.5">
      <SelectField
        label={c.form.formVersion}
        value={current?.id ?? ""}
        onChange={(e) => onChange(e.target.value)}
        options={forms.data.map((f) => ({
          value: f.id,
          label: `${f.versionLabel}${f.isSample ? ` (${c.sampleLabel})` : ""}`,
        }))}
      />
      {current?.isSample ? <Badge tone="warning">{c.sampleLabel}</Badge> : null}
    </div>
  );
}

function WithdrawDialog({
  studentId,
  relationships,
  data,
  onClose,
  onDone,
}: {
  studentId: string;
  relationships: GuardianRelationship[];
  data: StudentConsents;
  onClose: () => void;
  onDone: (deferred: boolean) => void;
}) {
  const [relationshipId, setRelationshipId] = useState(relationships[0]?.id ?? "");
  const [purposes, setPurposes] = useState<Purpose[]>([]);
  const [method, setMethod] = useState<Method>("paper_signed");
  const [signedOn, setSignedOn] = useState(today());
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Purposes whose latest decision of THIS guardian is "granted" (newest record first in the history).
  const granted = PURPOSES.filter((p) => {
    const latest = data.history.find(
      (r) => r.relationshipId === relationshipId && r.items.some((i) => i.purpose === p),
    );
    return latest?.items.find((i) => i.purpose === p)?.decision === "granted";
  });

  async function submit() {
    setError(null);
    if (!purposes.length) return setError(c.withdraw.nothing);
    if (!confirmed) return setError(c.withdraw.confirmCheck);
    setBusy(true);
    try {
      const out = await consentApi.withdraw(studentId, { relationshipId, purposes, method, signedOn });
      onDone(Object.values(out.followup ?? {}).includes("deferred"));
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
      title={c.withdraw.title}
      description={c.withdraw.onlyGranted}
      confirmLabel={c.withdraw.submit}
      variant="danger"
      busy={busy}
      error={error}
      onConfirm={() => void submit()}
    >
      <SelectField
        label={c.form.guardian}
        value={relationshipId}
        onChange={(e) => {
          setRelationshipId(e.target.value);
          setPurposes([]);
        }}
        options={relationships.map((r) => ({ value: r.id, label: r.guardian.fullName }))}
      />
      {granted.length ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold">{c.withdraw.purposes}</legend>
          {granted.map((p) => (
            <CheckboxField
              key={p}
              label={c.purpose[p]}
              checked={purposes.includes(p)}
              onChange={(e) =>
                setPurposes((cur) => (e.target.checked ? [...cur, p] : cur.filter((x) => x !== p)))
              }
            />
          ))}
        </fieldset>
      ) : (
        <Alert tone="info">{c.withdraw.nothing}</Alert>
      )}
      <SelectField
        label={c.form.method}
        value={method}
        onChange={(e) => setMethod(e.target.value as Method)}
        options={(Object.keys(c.method) as Method[]).map((m) => ({ value: m, label: c.method[m] }))}
      />
      <TextField
        label={c.form.signedOn}
        type="date"
        max={today()}
        value={signedOn}
        onChange={(e) => setSignedOn(e.target.value)}
      />
      <div className="rounded-control border border-danger/40 bg-danger-soft p-3 text-sm">
        <p className="font-semibold text-danger">{c.withdraw.consequenceTitle}</p>
        <ul className="mt-1 list-disc pl-5 text-ink">
          {c.withdraw.consequences.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>
      <CheckboxField
        label={c.withdraw.confirmCheck}
        checked={confirmed}
        onChange={(e) => setConfirmed(e.target.checked)}
      />
    </ConfirmDialog>
  );
}
