"use client";

import { StudentErrorState } from "./student-error";
import { ArrowRightLeft, FileSpreadsheet, GraduationCap, Plus, Search, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useCurrentSession } from "@/components/shell/session-gate";
import { Button } from "@/components/ui/button";
import { StudentListExportButton } from "./export-dialog";
import { EmptyState, PageSkeleton } from "@/components/ui/feedback";
import { SelectField } from "@/components/ui/field";
import { toApiError } from "@/lib/forms";
import { cn } from "@/lib/cn";
import { SEARCH_MIN_CHARS } from "@/lib/students/search";
import {
  branchLabel,
  type BranchOption,
  type EnrollmentStatus,
  type StudentFlag,
  type StudentListItem,
} from "@/lib/students/types";
import { useStudentData } from "@/lib/students/use-student-data";
import { format, vi } from "@/messages/vi";
import { CompletenessMeter } from "./completeness-meter";
import { PrototypeNotice } from "./prototype-notice";
import { StatusBadge } from "./status-badge";
import { StudentChip } from "./student-chip";

const t = vi.students.list;
const STATUSES: EnrollmentStatus[] = ["intake", "active", "paused", "withdrawn"];
const QUICK_FLAGS: { flag: StudentFlag; label: string }[] = [
  { flag: "incomplete", label: t.flagIncomplete },
  { flag: "no_assignee", label: t.flagNoAssignee },
  { flag: "no_consent", label: t.flagNoConsent },
  { flag: "guardian_unverified", label: t.flagGuardianUnverified },
];

type Load =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; items: StudentListItem[] };

/**
 * "Học sinh" (T053 + FR-009a prototype). Managers: one screen with quick search, filters, record status and the
 * shortcuts (create, import, assign, incomplete records). Teachers/specialists: only their assigned children,
 * each one tap from the child's card (SC-006). Sorted by name only — never by progress (FR-081a).
 */
export function StudentList() {
  const { session } = useCurrentSession();
  const data = useStudentData();
  const role = session.activeRole;
  const isCarer = role === "teacher" || role === "specialist";
  const can = (p: string) => session.permissions.includes(p);

  const [q, setQ] = useState("");
  const [branchId, setBranchId] = useState("");
  const [status, setStatus] = useState<"" | EnrollmentStatus>("");
  const [flags, setFlags] = useState<StudentFlag[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [all, setAll] = useState<StudentListItem[]>([]);
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [nonce, setNonce] = useState(0);

  const effectiveQ = q.trim().length >= SEARCH_MIN_CHARS ? q.trim() : "";

  useEffect(() => {
    if (isCarer) return;
    data.listBranches().then(setBranches, () => setBranches([]));
    // Unfiltered list feeds the shortcut counters.
    data.search({}).then(
      (r) => setAll(r.items),
      () => setAll([]),
    );
  }, [data, isCarer, nonce]);

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      data
        .search({
          ...(effectiveQ ? { q: effectiveQ } : {}),
          ...(branchId ? { branchId } : {}),
          ...(status ? { status: [status] } : {}),
          ...(flags.length ? { flags } : {}),
        })
        .then(
          (r) => alive && setLoad({ status: "ready", items: r.items }),
          (e: unknown) => alive && setLoad({ status: "error", message: toApiError(e).message }),
        );
    }, 200);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [data, effectiveQ, branchId, status, flags, nonce]);

  const counts = useMemo(
    () => ({
      incomplete: all.filter((s) => s.flags?.includes("incomplete")).length,
      unassigned: all.filter((s) => s.flags?.includes("no_assignee")).length,
    }),
    [all],
  );

  const toggleFlag = (flag: StudentFlag) =>
    setFlags((f) => (f.includes(flag) ? f.filter((x) => x !== flag) : [...f, flag]));
  const filtered = Boolean(effectiveQ || branchId || status || flags.length);
  const clear = () => {
    setQ("");
    setBranchId("");
    setStatus("");
    setFlags([]);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{isCarer ? vi.students.teacherTitle : vi.students.title}</h1>
        {!isCarer ? (
          <div className="flex flex-wrap gap-2">
            {/* Lane E (T156): list / pseudonymized export, shown only with an export permission. */}
            <StudentListExportButton />
            {can("transfer.request") ? (
              <Button asChild variant="secondary">
                <Link href="/hoc-sinh/chuyen-chi-nhanh">
                  <ArrowRightLeft className="size-5" aria-hidden />
                  {t.transfer}
                </Link>
              </Button>
            ) : null}
            {can("import.run") ? (
              <Button asChild variant="secondary">
                <Link href="/hoc-sinh/nhap-du-lieu">
                  <FileSpreadsheet className="size-5" aria-hidden />
                  {t.import}
                </Link>
              </Button>
            ) : null}
            {can("student.create") ? (
              <Button asChild>
                <Link href="/hoc-sinh/tao-moi">
                  <Plus className="size-5" aria-hidden />
                  {t.create}
                </Link>
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      <PrototypeNotice />

      {!isCarer && (counts.incomplete > 0 || counts.unassigned > 0) ? (
        <section aria-labelledby="todo-title" className="flex flex-col gap-2">
          <h2 id="todo-title" className="text-sm font-semibold text-ink-muted">
            {t.shortcutsTitle}
          </h2>
          <div className="flex flex-wrap gap-2">
            {counts.incomplete > 0 ? (
              <ShortcutButton
                pressed={flags.includes("incomplete")}
                onClick={() => toggleFlag("incomplete")}
                label={format(t.incompleteShortcut, { count: counts.incomplete })}
              />
            ) : null}
            {counts.unassigned > 0 ? (
              <ShortcutButton
                pressed={flags.includes("no_assignee")}
                onClick={() => toggleFlag("no_assignee")}
                label={format(t.unassignedShortcut, { count: counts.unassigned })}
              />
            ) : null}
          </div>
        </section>
      ) : null}

      <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-card">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="student-search" className="text-sm font-semibold">
            {t.searchLabel}
          </label>
          <p id="student-search-hint" className="text-sm text-ink-muted">
            {t.searchHint}
          </p>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-3.5 size-5 text-ink-muted"
              aria-hidden
            />
            <input
              id="student-search"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-describedby="student-search-hint"
              autoComplete="off"
              className="min-h-12 w-full rounded-control border border-line-strong bg-surface pl-11 pr-4 text-base"
            />
          </div>
        </div>
        {!isCarer ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              {branches.length > 1 ? (
                <SelectField
                  label={t.branch}
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  options={[
                    { value: "", label: t.allBranches },
                    ...branches.map((b) => ({ value: b.id, label: branchLabel(b) })),
                  ]}
                />
              ) : null}
              <SelectField
                label={t.status}
                value={status}
                onChange={(e) => setStatus(e.target.value as "" | EnrollmentStatus)}
                options={[
                  { value: "", label: t.allStatuses },
                  ...STATUSES.map((s) => ({ value: s, label: vi.students.enrollment[s] })),
                ]}
              />
            </div>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-semibold">{t.quickFilters}</legend>
              <div className="flex flex-wrap gap-2">
                {QUICK_FLAGS.map(({ flag, label }) => (
                  <ShortcutButton
                    key={flag}
                    pressed={flags.includes(flag)}
                    onClick={() => toggleFlag(flag)}
                    label={label}
                  />
                ))}
              </div>
            </fieldset>
          </>
        ) : null}
      </div>

      {load.status === "loading" ? (
        <PageSkeleton />
      ) : load.status === "error" ? (
        <StudentErrorState message={load.message} onRetry={() => setNonce((n) => n + 1)} />
      ) : load.items.length === 0 ? (
        filtered ? (
          <EmptyState
            icon={Search}
            title={t.emptyTitle}
            body={t.emptyBody}
            action={
              <Button variant="secondary" onClick={clear}>
                {t.clearFilters}
              </Button>
            }
          />
        ) : isCarer ? (
          <EmptyState icon={GraduationCap} title={t.teacherEmpty} body={t.teacherEmptyBody} />
        ) : (
          <EmptyState
            icon={GraduationCap}
            title={t.emptyAll}
            body={t.emptyAllBody}
            action={
              can("student.create") ? (
                <Button asChild>
                  <Link href="/hoc-sinh/tao-moi">{t.create}</Link>
                </Button>
              ) : undefined
            }
          />
        )
      ) : (
        <section aria-labelledby="list-count" className="flex flex-col gap-2">
          <h2 id="list-count" className="text-sm font-semibold text-ink-muted" aria-live="polite">
            {format(t.count, { count: load.items.length })}
          </h2>
          <ul className="flex flex-col gap-2">
            {load.items.map((s) => (
              <StudentRow key={s.id} student={s} manager={!isCarer} canAssign={can("assignment.manage")} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ShortcutButton({
  pressed,
  onClick,
  label,
}: {
  pressed: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-12 items-center rounded-full border px-4 text-sm font-medium",
        pressed
          ? "border-brand bg-brand-soft text-brand"
          : "border-line-strong bg-surface text-ink hover:bg-canvas",
      )}
    >
      {label}
    </button>
  );
}

function StudentRow({
  student: s,
  manager,
  canAssign,
}: {
  student: StudentListItem;
  manager: boolean;
  canAssign: boolean;
}) {
  const people = s.assignees.map((a) => a.displayName).join(", ");
  return (
    <li className="relative flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-card hover:border-brand/60 lg:grid lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1.2fr)] lg:items-center">
      <StudentChip student={s} href={`/hoc-sinh/${s.id}`} />
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge kind="enrollment" value={s.status} />
      </div>
      <div className="flex min-w-0 flex-col text-sm">
        {manager ? <span className="text-ink-muted">{s.branchName}</span> : null}
        {people ? (
          <span className="break-words">{people}</span>
        ) : (
          <span className="font-medium text-warning">{vi.students.list.noAssignee}</span>
        )}
      </div>
      {manager ? (
        <div className="flex items-center justify-between gap-3">
          {s.completeness ? <CompletenessMeter value={s.completeness} compact /> : <span />}
          {canAssign && !s.assignees.length ? (
            <Link
              href={`/hoc-sinh/${s.id}/phan-cong`}
              className="relative z-10 inline-flex min-h-12 items-center gap-1 rounded-control px-2 text-sm font-semibold text-brand hover:underline"
            >
              <UserPlus className="size-4" aria-hidden />
              {vi.students.list.assign}
              <span className="sr-only"> {s.fullName}</span>
            </Link>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
