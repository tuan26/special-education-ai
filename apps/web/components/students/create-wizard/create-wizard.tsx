"use client";

import { CheckCircle2, Save } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { CheckboxField, SelectField, TextField } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { useCurrentSession } from "@/components/shell/session-gate";
import { isApiError } from "@/lib/api/errors";
import { cn } from "@/lib/cn";
import { toApiError } from "@/lib/forms";
import { resolveConflict, syncOfflineDraft, type SyncDeps } from "@/lib/offline/draft-sync";
import { deviceDrafts, type DraftBase, type DraftPayload, type OfflineDraft } from "@/lib/offline/drafts";
import {
  branchLabel,
  type BranchOption,
  type CreateStudentInput,
  type DuplicateCandidate,
  type RelationType,
  type StudentDraft,
} from "@/lib/students/types";
import { useStudentData } from "@/lib/students/use-student-data";
import { format, vi } from "@/messages/vi";
import { PrototypeNotice } from "../prototype-notice";
import { validateChild, validateGuardian, type ChildForm, type GuardianForm } from "./validation";

const t = vi.students.create;
const RELATIONS: RelationType[] = [
  "mother",
  "father",
  "grandparent",
  "sibling",
  "legal_guardian",
  "other_caregiver",
];
const today = () => new Date().toISOString().slice(0, 10);

/**
 * Quick create (T054 prototype, FR-001, FR-082, FR-082a): 3 steps, exactly 4 required child fields, a guardian step
 * that can be skipped ("Bổ sung sau"), draft saved on leaving a field and with "Lưu nháp", duplicate check on save.
 * Without network (T056, US1-6, FR-073) the draft is kept on the device (S1 fields only, never files), shown as
 * "Đã lưu trên máy", and sent as soon as the device is back online ("Đã đồng bộ"); the device copy is then removed.
 * T201: the device draft remembers the server draft version it was based on; if the server draft changed meanwhile
 * nothing is overwritten — both versions are shown and the person chooses. A refusal for lost access / missing consent
 * erases the device copy; sending goes through the ordinary endpoint (re-checked by the server).
 */
const DEVICE_DRAFT_KIND = "student.create";
const isNetworkFailure = (e: unknown) =>
  (isApiError(e) && e.code === "network_error") ||
  (typeof navigator !== "undefined" && navigator.onLine === false);

export function CreateWizard() {
  const data = useStudentData();
  const userId = useCurrentSession().session.user.id;
  const localId = useRef<string | null>(null);
  const [draftWhere, setDraftWhere] = useState<{ where: "device" | "server"; savedAt: string } | null>(null);
  const [conflict, setConflict] = useState<{ device: OfflineDraft; server: StudentDraft | null } | null>(
    null,
  );
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [child, setChild] = useState<ChildForm>({
    fullName: "",
    dateOfBirth: "",
    monthOnly: false,
    branchId: "",
    startsOn: today(),
    preferredName: "",
  });
  const [guardian, setGuardian] = useState<GuardianForm>({
    fullName: "",
    phone: "",
    relationType: "",
    hasConsentAuthority: false,
    mayBeContacted: true,
  });
  const [guardianSkipped, setGuardianSkipped] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<{ id: string; savedAt: string } | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<DuplicateCandidate | null>(null);
  const [created, setCreated] = useState<{ id: string; code: string; name: string } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    data.listBranches().then(
      (all) => {
        const b = all.filter((x) => x.status !== "inactive");
        setBranches(b);
        if (b.length === 1) setChild((c) => ({ ...c, branchId: c.branchId || b[0]!.id }));
      },
      (e: unknown) => setFormError(toApiError(e).message),
    );
  }, [data]);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step, created]);

  const payload = (): CreateStudentInput => ({
    fullName: child.fullName.trim(),
    dateOfBirth: child.monthOnly ? `${child.dateOfBirth.slice(0, 7)}-01` : child.dateOfBirth,
    dobPrecision: child.monthOnly ? "month" : "day",
    branchId: child.branchId,
    startsOn: child.startsOn,
    ...(child.preferredName.trim() ? { preferredName: child.preferredName.trim() } : {}),
    ...(!guardianSkipped && guardian.fullName.trim()
      ? {
          guardian: {
            fullName: guardian.fullName.trim(),
            phone: guardian.phone.trim(),
            relationType: guardian.relationType as RelationType,
            hasConsentAuthority: guardian.hasConsentAuthority ?? false,
            mayBeContacted: guardian.mayBeContacted ?? true,
          },
        }
      : {}),
    ...(draft ? { draftId: draft.id } : {}),
  });

  async function saveOnDevice() {
    const store = deviceDrafts();
    if (!store) return;
    const formState: DraftPayload = { child: { ...child }, guardian: { ...guardian }, guardianSkipped };
    const base: DraftBase | undefined = draft ? { serverId: draft.id, updatedAt: draft.savedAt } : undefined;
    const d = await store.save(userId, {
      ...(localId.current ? { id: localId.current } : {}),
      kind: DEVICE_DRAFT_KIND,
      level: "S1",
      payload: formState,
      ...(base ? { base } : {}),
    });
    localId.current = d.id;
    setDraftWhere({ where: "device", savedAt: d.savedAt });
  }

  async function forgetDeviceDraft() {
    if (!localId.current) return;
    await deviceDrafts()
      ?.remove(userId, localId.current)
      .catch(() => undefined);
    localId.current = null;
  }

  /** Sends the device draft through the ordinary draft endpoint (T201: version check, never overwrite). */
  function syncDeps(device: OfflineDraft): SyncDeps<StudentDraft> | null {
    const store = deviceDrafts();
    if (!store) return null;
    return {
      store,
      userId,
      draft: device,
      current: async (serverId) => {
        const d = (await data.listDrafts()).find((x) => x.id === serverId);
        return d ? { updatedAt: d.updatedAt } : null;
      },
      send: (_d, serverId) => data.saveDraft({ ...(serverId ? { id: serverId } : {}), payload: payload() }),
    };
  }

  function synced(d: StudentDraft) {
    localId.current = null;
    setDraft({ id: d.id, savedAt: d.updatedAt });
    setDraftWhere({ where: "server", savedAt: d.updatedAt });
  }

  async function syncDeviceDraft(): Promise<boolean> {
    const store = deviceDrafts();
    if (!store || !localId.current) return false;
    const device = await store.get(userId, localId.current);
    if (!device) {
      localId.current = null;
      return false;
    }
    const deps = syncDeps(device);
    if (!deps) return false;
    const out = await syncOfflineDraft(deps);
    if (out.kind === "synced") synced(out.result);
    else if (out.kind === "conflict") {
      const server = device.base
        ? ((await data.listDrafts().catch(() => [])).find((x) => x.id === device.base!.serverId) ?? null)
        : null;
      setConflict({ device, server });
    } else if (out.kind === "denied") {
      localId.current = null;
      setDraftWhere(null);
      setDraftNotice(t.draftDenied);
    }
    return true;
  }

  async function chooseVersion(choice: "server" | "device") {
    if (!conflict) return;
    const deps = syncDeps(conflict.device);
    if (!deps) return;
    const out = await resolveConflict(deps, choice);
    if (out.kind === "discarded") {
      localId.current = null;
      const p = (conflict.server?.payload ?? {}) as Partial<CreateStudentInput>;
      setChild((c) => ({
        ...c,
        fullName: p.fullName ?? "",
        dateOfBirth: p.dateOfBirth ?? "",
        branchId: p.branchId ?? c.branchId,
        startsOn: p.startsOn ?? c.startsOn,
        preferredName: p.preferredName ?? "",
      }));
      if (conflict.server) synced(conflict.server);
    } else if (out.kind === "synced") synced(out.result);
    setConflict(null);
  }

  async function saveDraft() {
    if (!child.fullName.trim() && !child.dateOfBirth) return;
    if (conflict) return; // the person must choose first: nothing is sent while a conflict is shown
    setSavingDraft(true);
    try {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        await saveOnDevice().catch(() => undefined);
        return;
      }
      if (localId.current) {
        // Save the latest form on the device first, then send it with the version check.
        await saveOnDevice().catch(() => undefined);
        if (await syncDeviceDraft()) return;
      }
      const d = await data.saveDraft({ ...(draft ? { id: draft.id } : {}), payload: payload() });
      setDraft({ id: d.id, savedAt: d.updatedAt });
      setDraftWhere({ where: "server", savedAt: d.updatedAt });
      await forgetDeviceDraft();
    } catch (e) {
      // Draft failures never block the person; without network the form is kept on the device.
      if (isNetworkFailure(e)) await saveOnDevice().catch(() => undefined);
    } finally {
      setSavingDraft(false);
    }
  }

  // Restore a device draft left by a previous visit without network, then sync it when the network comes back.
  const saveDraftRef = useRef(saveDraft);
  saveDraftRef.current = saveDraft;
  const syncRef = useRef(syncDeviceDraft);
  syncRef.current = syncDeviceDraft;
  const restoredRef = useRef(false);
  useEffect(() => {
    const store = deviceDrafts();
    if (!store) return;
    let cancelled = false;
    void store
      .list(userId)
      .then((all) => {
        const d = all.find((x) => x.kind === DEVICE_DRAFT_KIND);
        if (!d || cancelled) return;
        const p = d.payload as { child?: ChildForm; guardian?: GuardianForm; guardianSkipped?: boolean };
        localId.current = d.id;
        if (p.child) setChild(p.child);
        if (p.guardian) setGuardian(p.guardian);
        setGuardianSkipped(!!p.guardianSkipped);
        if (d.base) setDraft({ id: d.base.serverId, savedAt: d.base.updatedAt });
        setDraftWhere({ where: "device", savedAt: d.savedAt });
        if (typeof navigator === "undefined" || navigator.onLine) restoredRef.current = true;
      })
      .catch(() => undefined);
    const online = () => {
      if (localId.current) void syncRef.current().catch(() => undefined);
    };
    window.addEventListener("online", online);
    return () => {
      cancelled = true;
      window.removeEventListener("online", online);
    };
  }, [userId]);
  // A draft restored while online is sent right away (with the version check).
  useEffect(() => {
    if (!restoredRef.current || !localId.current) return;
    restoredRef.current = false;
    void syncRef.current().catch(() => undefined);
  }, [child, draftWhere]);

  function next(event: FormEvent) {
    event.preventDefault();
    if (step === 0) {
      const e = validateChild(child, new Date());
      setErrors(e);
      if (Object.keys(e).length) return;
      setStep(1);
    } else if (step === 1) {
      const e = validateGuardian(guardian);
      setErrors(e);
      if (Object.keys(e).length) return;
      setGuardianSkipped(false);
      setStep(2);
    }
  }

  async function submit(acknowledged = false) {
    setSubmitting(true);
    setFormError(null);
    try {
      const result = await data.createStudent({
        ...payload(),
        ...(acknowledged ? { duplicateAcknowledged: true } : {}),
      });
      if (result.kind === "possible_duplicate") {
        setDuplicate(result.candidates[0] ?? null);
        return;
      }
      setDuplicate(null);
      await forgetDeviceDraft();
      setCreated({ id: result.student.id, code: result.student.studentCode, name: result.student.fullName });
    } catch (error) {
      setFormError(toApiError(error).message);
    } finally {
      setSubmitting(false);
    }
  }

  if (created) {
    return (
      <div className="mx-auto flex max-w-xl flex-col gap-5">
        <h1 ref={headingRef} tabIndex={-1} className="sr-only">
          {t.title}
        </h1>
        <section className="flex flex-col items-center gap-3 rounded-card border border-success/30 bg-success-soft p-6 text-center">
          <CheckCircle2 className="size-10 text-success" aria-hidden />
          <p role="status" className="text-lg font-semibold">
            {format(t.created, { name: created.name, code: created.code })}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link href={`/hoc-sinh/${created.id}`}>{t.openCreated}</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="/hoc-sinh/tao-moi" onClick={() => window.location.reload()}>
                {t.createAnother}
              </Link>
            </Button>
          </div>
        </section>
      </div>
    );
  }

  const branchName = branches.find((b) => b.id === child.branchId)?.name ?? "";

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-bold outline-none">
          {t.title}
        </h1>
        <Stepper step={step} />
      </div>
      <PrototypeNotice />
      {step < 2 ? <FormAlert message={formError} /> : null}
      {draftNotice ? <Alert tone="warning">{draftNotice}</Alert> : null}
      {conflict ? <DraftConflict conflict={conflict} onChoose={(c) => void chooseVersion(c)} /> : null}

      {step === 0 ? (
        <form
          noValidate
          onSubmit={next}
          className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-card sm:p-6"
        >
          <p className="text-ink-muted">{t.intro}</p>
          <TextField
            label={`${t.fullName} (${vi.common.required})`}
            value={child.fullName}
            onChange={(e) => setChild({ ...child, fullName: e.target.value })}
            onBlur={saveDraft}
            autoComplete="off"
            error={errors.fullName}
          />
          <TextField
            label={`${t.dateOfBirth} (${vi.common.required})`}
            type={child.monthOnly ? "month" : "date"}
            value={child.monthOnly ? child.dateOfBirth.slice(0, 7) : child.dateOfBirth}
            max={today()}
            onChange={(e) => setChild({ ...child, dateOfBirth: e.target.value })}
            onBlur={saveDraft}
            error={errors.dateOfBirth}
          />
          <CheckboxField
            label={t.dobMonthOnly}
            checked={child.monthOnly}
            onChange={(e) =>
              setChild({ ...child, monthOnly: e.target.checked, dateOfBirth: child.dateOfBirth.slice(0, 7) })
            }
          />
          <SelectField
            label={`${t.branch} (${vi.common.required})`}
            value={child.branchId}
            onChange={(e) => setChild({ ...child, branchId: e.target.value })}
            onBlur={saveDraft}
            error={errors.branchId}
            options={[
              { value: "", label: vi.students.list.branch },
              ...branches.map((b) => ({ value: b.id, label: branchLabel(b) })),
            ]}
          />
          <TextField
            label={`${t.startsOn} (${vi.common.required})`}
            type="date"
            value={child.startsOn}
            onChange={(e) => setChild({ ...child, startsOn: e.target.value })}
            onBlur={saveDraft}
            error={errors.startsOn}
          />
          <details className="rounded-control border border-line p-3">
            <summary className="flex min-h-12 cursor-pointer items-center font-semibold">
              {t.moreFields}
            </summary>
            <TextField
              className="mt-2"
              label={`${t.preferredName} (${vi.common.optional})`}
              value={child.preferredName}
              onChange={(e) => setChild({ ...child, preferredName: e.target.value })}
              onBlur={saveDraft}
            />
          </details>
          <WizardFooter draft={draftWhere} savingDraft={savingDraft} onDraft={saveDraft}>
            <Button type="submit">{vi.common.continue}</Button>
          </WizardFooter>
        </form>
      ) : null}

      {step === 1 ? (
        <form
          noValidate
          onSubmit={next}
          className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-card sm:p-6"
        >
          <p className="text-ink-muted">{t.guardianIntro}</p>
          <TextField
            label={t.guardianName}
            value={guardian.fullName}
            onChange={(e) => setGuardian({ ...guardian, fullName: e.target.value })}
            onBlur={saveDraft}
            autoComplete="off"
            error={errors.guardianName}
          />
          <TextField
            label={t.guardianPhone}
            type="tel"
            inputMode="tel"
            value={guardian.phone}
            onChange={(e) => setGuardian({ ...guardian, phone: e.target.value })}
            onBlur={saveDraft}
            autoComplete="off"
            error={errors.guardianPhone}
          />
          <SelectField
            label={t.relationType}
            value={guardian.relationType}
            onChange={(e) => setGuardian({ ...guardian, relationType: e.target.value as RelationType | "" })}
            error={errors.relationType}
            options={[
              { value: "", label: t.chooseRelation },
              ...RELATIONS.map((r) => ({ value: r, label: vi.students.relation[r] })),
            ]}
          />
          <CheckboxField
            label={t.consentAuthority}
            hint={t.consentAuthorityHint}
            checked={guardian.hasConsentAuthority ?? false}
            onChange={(e) => setGuardian({ ...guardian, hasConsentAuthority: e.target.checked })}
          />
          <CheckboxField
            label={t.mayBeContacted}
            checked={guardian.mayBeContacted ?? true}
            onChange={(e) => setGuardian({ ...guardian, mayBeContacted: e.target.checked })}
          />
          <WizardFooter draft={draftWhere} savingDraft={savingDraft} onDraft={saveDraft}>
            <Button type="button" variant="ghost" onClick={() => setStep(0)}>
              {vi.common.back}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setErrors({});
                setGuardianSkipped(true);
                setStep(2);
              }}
            >
              {t.skipGuardian}
            </Button>
            <Button type="submit">{vi.common.continue}</Button>
          </WizardFooter>
        </form>
      ) : null}

      {step === 2 ? (
        <section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-card sm:p-6">
          <h2 className="text-lg font-semibold">{t.reviewTitle}</h2>
          <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[auto_1fr]">
            <ReviewRow label={t.fullName} value={child.fullName} />
            {child.preferredName ? <ReviewRow label={t.preferredName} value={child.preferredName} /> : null}
            <ReviewRow
              label={t.dateOfBirth}
              value={
                child.monthOnly
                  ? child.dateOfBirth.slice(0, 7).split("-").reverse().join("/")
                  : child.dateOfBirth.split("-").reverse().join("/")
              }
            />
            <ReviewRow label={t.branch} value={branchName} />
            <ReviewRow label={t.startsOn} value={child.startsOn.split("-").reverse().join("/")} />
            <ReviewRow
              label={vi.students.guardians.title}
              value={
                guardianSkipped || !guardian.fullName.trim()
                  ? t.guardianSkipped
                  : `${guardian.fullName} — ${vi.students.relation[guardian.relationType as RelationType]} — ${guardian.phone}`
              }
            />
            {!guardianSkipped && guardian.fullName.trim() ? (
              <ReviewRow
                label={t.reviewFlags}
                value={[
                  guardian.hasConsentAuthority ? t.reviewConsentAuthority : t.reviewNoConsentAuthority,
                  guardian.mayBeContacted === false
                    ? t.reviewNotContacted
                    : vi.students.guardians.contactable,
                ].join(" · ")}
              />
            ) : null}
          </dl>
          {duplicate ? (
            <Alert tone="warning" title={t.duplicateTitle}>
              <p>{format(t.duplicateBody, { branch: duplicate.branchName, code: duplicate.studentCode })}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {duplicate.studentId && duplicate.inScope ? (
                  <Button asChild variant="secondary">
                    <Link href={`/hoc-sinh/${duplicate.studentId}`}>{t.duplicateOpen}</Link>
                  </Button>
                ) : null}
                <Button variant="secondary" onClick={() => submit(true)} loading={submitting}>
                  {t.duplicateConfirm}
                </Button>
              </div>
            </Alert>
          ) : null}
          <FormAlert message={formError} />
          <WizardFooter draft={draftWhere} savingDraft={savingDraft} onDraft={saveDraft}>
            <Button type="button" variant="ghost" onClick={() => setStep(1)}>
              {vi.common.back}
            </Button>
            {!duplicate ? (
              <Button
                type="button"
                onClick={() => submit(false)}
                loading={submitting}
                loadingText={t.submitting}
              >
                {t.submit}
              </Button>
            ) : null}
          </WizardFooter>
        </section>
      ) : null}
    </div>
  );
}

function Stepper({ step }: { step: number }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium text-ink-muted">
        {format(t.stepOf, { step: step + 1, total: t.steps.length })}: {t.steps[step]}
      </p>
      <ol className="flex gap-1.5" aria-hidden>
        {t.steps.map((label, i) => (
          <li key={label} className={cn("h-1.5 flex-1 rounded-full", i <= step ? "bg-brand" : "bg-line")} />
        ))}
      </ol>
    </div>
  );
}

const hhmm = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  });

/** T201 / FR-073: both versions side by side; nothing is sent until the person chooses. */
function DraftConflict({
  conflict,
  onChoose,
}: {
  conflict: { device: OfflineDraft; server: StudentDraft | null };
  onChoose: (choice: "server" | "device") => void;
}) {
  const dev = ((conflict.device.payload as { child?: Partial<ChildForm> }).child ?? {}) as Partial<ChildForm>;
  const srv = (conflict.server?.payload ?? {}) as Partial<CreateStudentInput>;
  const line = (name?: string, dob?: string) =>
    [name?.trim() || t.conflictEmpty, dob?.trim() || ""].filter(Boolean).join(" · ");
  return (
    <section
      role="alertdialog"
      aria-labelledby="draft-conflict-title"
      aria-describedby="draft-conflict-body"
      className="flex flex-col gap-3 rounded-control border border-warning bg-surface p-4"
    >
      <h2 id="draft-conflict-title" className="text-lg font-semibold">
        {t.conflictTitle}
      </h2>
      <p id="draft-conflict-body" className="text-sm">
        {t.conflictBody}
      </p>
      <dl className="grid gap-2 text-sm">
        <div>
          <dt className="font-semibold">
            {format(t.conflictDevice, { time: hhmm(conflict.device.savedAt) })}
          </dt>
          <dd>{line(dev.fullName, dev.dateOfBirth)}</dd>
        </div>
        <div>
          <dt className="font-semibold">
            {format(t.conflictServer, { time: conflict.server ? hhmm(conflict.server.updatedAt) : "—" })}
          </dt>
          <dd>{line(srv.fullName, srv.dateOfBirth)}</dd>
        </div>
      </dl>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" onClick={() => onChoose("device")}>
          {t.conflictKeepDevice}
        </Button>
        <Button type="button" variant="secondary" onClick={() => onChoose("server")}>
          {t.conflictKeepServer}
        </Button>
      </div>
    </section>
  );
}

function WizardFooter({
  draft,
  savingDraft,
  onDraft,
  children,
}: {
  draft: { where: "device" | "server"; savedAt: string } | null;
  savingDraft: boolean;
  onDraft: () => void;
  children: React.ReactNode;
}) {
  const time = draft
    ? new Date(draft.savedAt).toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Ho_Chi_Minh",
      })
    : "";
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-4">
      <p className="text-sm text-ink-muted" role="status" aria-live="polite">
        {draft ? format(draft.where === "device" ? t.draftLocal : t.draftSaved, { time }) : ""}
      </p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          onClick={onDraft}
          loading={savingDraft}
          loadingText={vi.common.saving}
        >
          <Save className="size-5" aria-hidden />
          {t.saveDraft}
        </Button>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">{children}</div>
      </div>
    </div>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="font-medium break-words">{value}</dd>
    </>
  );
}
