"use client";

import { StudentErrorState } from "../student-error";
import { ArrowLeft, ArrowRightLeft, Inbox } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useCurrentSession } from "@/components/shell/session-gate";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert, EmptyState, PageSkeleton } from "@/components/ui/feedback";
import { SelectField, TextField } from "@/components/ui/field";
import { formatDate } from "@/lib/format";
import { toApiError } from "@/lib/forms";
import {
  branchLabel,
  type BranchOption,
  type BranchTransfer,
  type StudentListItem,
  type TransferReason,
} from "@/lib/students/types";
import { useStudentData } from "@/lib/students/use-student-data";
import { format, vi } from "@/messages/vi";
import { PrototypeNotice } from "../prototype-notice";
import { StudentChip } from "../student-chip";

const t = vi.students.transfer;
const REASONS = Object.keys(t.reasons) as TransferReason[];
const today = () => new Date().toISOString().slice(0, 10);

type Loaded = {
  students: StudentListItem[];
  /** Destinations (D-36: active branches of the organization). */
  branches: BranchOption[];
  /** Branches of the caller's scope with their status (warning for children left in an inactive branch). */
  scopeBranches: BranchOption[];
  pending: BranchTransfer[];
};
const childName = (p: BranchTransfer) => p.student?.fullName ?? t.childOtherBranch;

/**
 * Branch transfers (T149 prototype, FR-078 → FR-080, FR-085): warning for children left in an inactive branch,
 * pending requests to accept/reject, and a request form whose confirmation states the consequences.
 */
export function TransfersScreen() {
  const data = useStudentData();
  const { session } = useCurrentSession();
  const canDecide = session.permissions.includes("transfer.decide");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState({ studentId: "", toBranchId: "", effectiveOn: today(), reasonCode: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<{
    transfer: BranchTransfer;
    decision: "accept" | "reject";
  } | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([
      data.search({}),
      data.listBranches("transfer_target"),
      data.listBranches(),
      data.listTransfers(),
    ]).then(
      ([s, branches, scopeBranches, pending]) =>
        alive && setLoaded({ students: s.items, branches, scopeBranches, pending }),
      (e: unknown) => alive && setLoadError(toApiError(e).message),
    );
    return () => {
      alive = false;
    };
  }, [data, nonce]);

  if (loadError)
    return (
      <Shell>
        <StudentErrorState
          message={loadError}
          onRetry={() => {
            setLoadError(null);
            setNonce((n) => n + 1);
          }}
        />
      </Shell>
    );
  if (!loaded)
    return (
      <Shell>
        <PageSkeleton />
      </Shell>
    );

  const inactiveIds = new Set(loaded.scopeBranches.filter((b) => b.status === "inactive").map((b) => b.id));
  const stranded = loaded.students.filter((s) => inactiveIds.has(s.branchId) && s.status !== "withdrawn");
  const student = loaded.students.find((s) => s.id === form.studentId);
  const target = loaded.branches.find((b) => b.id === form.toBranchId);

  function validate(event: FormEvent) {
    event.preventDefault();
    const e: Record<string, string> = {};
    const need = (f: string) => format(vi.students.create.required, { field: f.toLowerCase() });
    if (!form.studentId) e.studentId = need(t.student);
    if (!form.toBranchId) e.toBranchId = need(t.toBranch);
    else if (student && student.branchId === form.toBranchId) e.toBranchId = t.sameBranch;
    if (!form.reasonCode) e.reasonCode = need(t.reason);
    setErrors(e);
    if (!Object.keys(e).length) {
      setActionError(null);
      setConfirming(true);
    }
  }

  async function submit() {
    if (!student || !target) return;
    setBusy(true);
    setActionError(null);
    try {
      const r = await data.requestTransfer(student.id, {
        toBranchId: target.id,
        effectiveOn: form.effectiveOn,
        reasonCode: form.reasonCode as TransferReason,
      });
      const msg =
        r.status === "applied" ? t.sentApplied : r.status === "accepted" ? t.sentScheduled : t.sentPending;
      setNotice(
        format(msg, { name: student.fullName, to: target.name }) +
          (r.parentRoleReminder ? ` ${format(t.parentRoleReminder, { count: r.parentRoleReminder })}` : ""),
      );
      setConfirming(false);
      setForm({ studentId: "", toBranchId: "", effectiveOn: today(), reasonCode: "" });
      setNonce((n) => n + 1);
    } catch (e) {
      setActionError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  async function decide() {
    if (!deciding) return;
    setBusy(true);
    setActionError(null);
    try {
      await data.decideTransfer(deciding.transfer.id, deciding.decision);
      setNotice(
        format(deciding.decision === "accept" ? t.accepted : t.rejected, {
          name: childName(deciding.transfer),
          to: deciding.transfer.toBranchName,
        }),
      );
      setDeciding(null);
      setNonce((n) => n + 1);
    } catch (e) {
      setActionError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {stranded.length ? (
        <Alert tone="warning" title={format(t.inactiveWarning, { count: stranded.length })}>
          <ul className="mt-1 flex flex-col gap-1">
            {stranded.map((s) => (
              <li key={s.id}>
                {s.fullName} — {s.branchName}
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-labelledby="pending-title" className="flex flex-col gap-3">
          <h2 id="pending-title" className="text-lg font-semibold">
            {t.pendingTitle}
          </h2>
          {loaded.pending.length ? (
            <ul className="flex flex-col gap-2">
              {loaded.pending.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-card"
                >
                  {p.student ? (
                    <StudentChip student={p.student} size="sm" />
                  ) : (
                    <span className="font-semibold">{t.childOtherBranch}</span>
                  )}
                  <div className="flex flex-col text-sm">
                    <span className="font-medium">
                      {format(t.fromTo, { from: p.fromBranchName, to: p.toBranchName })}
                    </span>
                    <span className="text-ink-muted">
                      {format(t.effective, { date: formatDate(p.effectiveOn) })} · {t.reasons[p.reasonCode]}
                    </span>
                    <span className="text-ink-muted">
                      {format(t.requestedBy, { name: p.requestedByName })}
                    </span>
                  </div>
                  {(p.canDecide ?? canDecide) ? (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Button onClick={() => setDeciding({ transfer: p, decision: "accept" })}>
                        {t.accept}
                        <span className="sr-only"> {childName(p)}</span>
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => setDeciding({ transfer: p, decision: "reject" })}
                      >
                        {t.reject}
                        <span className="sr-only"> {childName(p)}</span>
                      </Button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={Inbox} title={t.pendingNone} />
          )}
        </section>

        <form
          noValidate
          onSubmit={validate}
          aria-labelledby="new-transfer-title"
          className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-card"
        >
          <h2 id="new-transfer-title" className="text-lg font-semibold">
            {t.newTitle}
          </h2>
          {loaded.students.length ? null : <p className="text-sm text-ink-muted">{t.emptyStudents}</p>}
          <SelectField
            label={t.student}
            value={form.studentId}
            onChange={(e) => setForm({ ...form, studentId: e.target.value })}
            error={errors.studentId}
            hint={student ? format(t.currentBranch, { branch: student.branchName }) : undefined}
            options={[
              { value: "", label: t.chooseStudent },
              ...loaded.students
                .filter((s) => s.status !== "withdrawn" && s.status !== "merged")
                .map((s) => ({ value: s.id, label: s.fullName })),
            ]}
          />
          <SelectField
            label={t.toBranch}
            value={form.toBranchId}
            onChange={(e) => setForm({ ...form, toBranchId: e.target.value })}
            error={errors.toBranchId}
            options={[
              { value: "", label: t.chooseBranch },
              ...loaded.branches
                .filter((b) => b.status !== "inactive")
                .map((b) => ({ value: b.id, label: branchLabel(b) })),
            ]}
          />
          <TextField
            label={t.effectiveOn}
            type="date"
            value={form.effectiveOn}
            onChange={(e) => setForm({ ...form, effectiveOn: e.target.value })}
          />
          <SelectField
            label={t.reason}
            value={form.reasonCode}
            onChange={(e) => setForm({ ...form, reasonCode: e.target.value })}
            error={errors.reasonCode}
            options={[
              { value: "", label: t.chooseReason },
              ...REASONS.map((r) => ({ value: r, label: t.reasons[r] })),
            ]}
          />
          <Button type="submit">
            <ArrowRightLeft className="size-5" aria-hidden />
            {t.submit}
          </Button>
        </form>
      </div>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={format(t.confirmTitle, { name: student?.fullName ?? "", to: target?.name ?? "" })}
        description={t.confirmBody}
        confirmLabel={t.confirm}
        busy={busy}
        error={actionError}
        onConfirm={submit}
      />
      <ConfirmDialog
        open={deciding !== null}
        onOpenChange={(o) => (o ? undefined : setDeciding(null))}
        title={format(deciding?.decision === "reject" ? t.rejectTitle : t.acceptTitle, {
          name: deciding ? childName(deciding.transfer) : "",
        })}
        description={format(deciding?.decision === "reject" ? t.rejectBody : t.acceptBody, {
          to: deciding?.transfer.toBranchName ?? "",
          from: deciding?.transfer.fromBranchName ?? "",
        })}
        confirmLabel={deciding?.decision === "reject" ? t.reject : t.accept}
        variant={deciding?.decision === "reject" ? "danger" : "primary"}
        busy={busy}
        error={actionError}
        onConfirm={decide}
      />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/hoc-sinh"
        className="-my-2 inline-flex min-h-12 w-fit items-center gap-2 text-sm font-semibold text-brand hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {vi.students.detail.back}
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <p className="text-ink-muted">{t.intro}</p>
      </div>
      <PrototypeNotice />
      {children}
    </div>
  );
}
