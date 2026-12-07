"use client";

import { StudentErrorState } from "../student-error";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert, PageSkeleton } from "@/components/ui/feedback";
import { SelectField, TextField } from "@/components/ui/field";
import { formatDate } from "@/lib/format";
import { toApiError } from "@/lib/forms";
import type { AssignableMember, CareRole, StudentAssignment, StudentDetail } from "@/lib/students/types";
import { useStudentData } from "@/lib/students/use-student-data";
import { format, vi } from "@/messages/vi";
import { PrototypeNotice } from "../prototype-notice";
import { StudentChip } from "../student-chip";

const a = vi.students.assignments;
const CARE_ROLES: CareRole[] = ["lead_teacher", "teacher", "lead_specialist", "consulting_specialist"];
const today = () => new Date().toISOString().slice(0, 10);

/**
 * Assign teachers/specialists (T065 prototype, FR-021 → FR-023): the picker only lists people holding the matching
 * role in the child's branch; ending an assignment states its consequence first (FR-085).
 */
export function AssignmentsScreen({ studentId }: { studentId: string }) {
  const data = useStudentData();
  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [list, setList] = useState<StudentAssignment[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [careRole, setCareRole] = useState<CareRole>("lead_teacher");
  const [people, setPeople] = useState<AssignableMember[]>([]);
  const [membershipId, setMembershipId] = useState("");
  const [startsOn, setStartsOn] = useState(today());
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [ending, setEnding] = useState<StudentAssignment | null>(null);
  const [endBusy, setEndBusy] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);
  const [personError, setPersonError] = useState<string | undefined>();

  const [nonce, setNonce] = useState(0);
  const reload = () => setNonce((n) => n + 1);

  useEffect(() => {
    Promise.all([data.getStudent(studentId), data.listAssignments(studentId)]).then(
      ([s, l]) => {
        setStudent(s);
        setList(l);
      },
      (e: unknown) => setLoadError(toApiError(e).message),
    );
  }, [data, studentId, nonce]);

  useEffect(() => {
    setMembershipId("");
    data.listAssignable(studentId, careRole).then(setPeople, () => setPeople([]));
  }, [data, studentId, careRole]);

  if (loadError) return <StudentErrorState message={loadError} />;
  if (!student || !list) return <PageSkeleton />;

  const current = list.filter((x) => !x.endsOn);
  const past = list.filter((x) => x.endsOn);

  async function add(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    setNotice(null);
    if (!membershipId) {
      setPersonError(format(vi.students.create.required, { field: a.person.toLowerCase() }));
      return;
    }
    setPersonError(undefined);
    const isLead = careRole === "lead_teacher" || careRole === "lead_specialist";
    if (isLead && current.some((x) => x.careRole === careRole)) {
      setFormError(format(a.leadExists, { role: vi.students.careRole[careRole].toLowerCase() }));
      return;
    }
    setBusy(true);
    try {
      const created = await data.addAssignment(studentId, { membershipId, careRole, startsOn });
      setNotice(format(a.added, { name: created.displayName }));
      setMembershipId("");
      reload();
    } catch (error) {
      setFormError(toApiError(error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmEnd() {
    if (!ending) return;
    setEndBusy(true);
    setEndError(null);
    try {
      await data.endAssignment(ending.id, { endsOn: today(), reasonCode: "manual" });
      setNotice(format(a.ended, { name: ending.displayName }));
      setEnding(null);
      reload();
    } catch (error) {
      setEndError(toApiError(error).message);
    } finally {
      setEndBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <Link
        href={`/hoc-sinh/${studentId}`}
        className="inline-flex min-h-12 w-fit items-center gap-2 text-sm font-semibold text-brand hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {student.fullName}
      </Link>
      <div className="flex flex-col gap-3">
        <h1 className="text-2xl font-bold">{a.title}</h1>
        <StudentChip student={student} />
        <p className="text-ink-muted">{a.intro}</p>
      </div>
      <PrototypeNotice />
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-labelledby="current-title" className="flex flex-col gap-3">
          <h2 id="current-title" className="text-lg font-semibold">
            {a.current}
          </h2>
          {current.length ? (
            <ul className="flex flex-col gap-2">
              {current.map((x) => (
                <li
                  key={x.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-4 shadow-card"
                >
                  <div className="min-w-0">
                    <p className="font-semibold break-words">{x.displayName}</p>
                    <p className="text-sm text-ink-muted">
                      {vi.students.careRole[x.careRole]} · {format(a.since, { date: formatDate(x.startsOn) })}
                    </p>
                  </div>
                  <Button variant="secondary" onClick={() => setEnding(x)}>
                    {a.end}
                    <span className="sr-only"> {x.displayName}</span>
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-card border border-dashed border-line-strong bg-surface p-4 text-ink-muted">
              {a.none}
            </p>
          )}

          {past.length ? (
            <>
              <h2 className="mt-2 text-sm font-semibold text-ink-muted">{a.history}</h2>
              <ul className="flex flex-col gap-1 text-sm">
                {past.map((x) => (
                  <li key={x.id} className="text-ink-muted">
                    {x.displayName} · {vi.students.careRole[x.careRole]} ·{" "}
                    {format(a.period, { from: formatDate(x.startsOn), to: formatDate(x.endsOn!) })}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>

        <form
          noValidate
          onSubmit={add}
          aria-labelledby="add-title"
          className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-card"
        >
          <h2 id="add-title" className="text-lg font-semibold">
            {a.addTitle}
          </h2>
          <SelectField
            label={a.careRole}
            value={careRole}
            onChange={(e) => setCareRole(e.target.value as CareRole)}
            options={CARE_ROLES.map((r) => ({ value: r, label: vi.students.careRole[r] }))}
          />
          <SelectField
            label={a.person}
            value={membershipId}
            onChange={(e) => setMembershipId(e.target.value)}
            error={personError}
            options={[
              { value: "", label: a.choosePerson },
              ...people.map((p) => ({
                value: p.membershipId,
                label: `${p.displayName} — ${format(a.load, { count: p.activeStudentCount })}`,
              })),
            ]}
          />
          <TextField
            label={a.startsOn}
            type="date"
            value={startsOn}
            onChange={(e) => setStartsOn(e.target.value)}
          />
          {formError ? <Alert tone="danger">{formError}</Alert> : null}
          <Button type="submit" loading={busy}>
            {a.add}
          </Button>
        </form>
      </div>

      <ConfirmDialog
        open={ending !== null}
        onOpenChange={(o) => (o ? undefined : setEnding(null))}
        title={format(a.endTitle, { name: ending?.displayName ?? "" })}
        description={format(a.endBody, { name: ending?.displayName ?? "" })}
        confirmLabel={a.endConfirm}
        variant="danger"
        busy={endBusy}
        error={endError}
        onConfirm={confirmEnd}
      />
    </div>
  );
}
