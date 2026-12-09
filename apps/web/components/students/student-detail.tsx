"use client";

import { StudentErrorState } from "./student-error";
import { ArrowLeft, Construction, GitMerge, UserPlus } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useCurrentSession } from "@/components/shell/session-gate";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState, PageSkeleton } from "@/components/ui/feedback";
import { Tabs } from "@/components/ui/tabs";
import { formatDate } from "@/lib/format";
import type { SpecialistOverview, StudentDetail, StudentTab, TeacherCard } from "@/lib/students/types";
import { useStudentData } from "@/lib/students/use-student-data";
import { useLoader } from "@/lib/use-loader";
import { format, vi } from "@/messages/vi";
import { viMerge } from "@/messages/vi-merge";
import { CompletenessMeter } from "./completeness-meter";
import { FullExportButton } from "./export-dialog";
import { GuardiansTab } from "./guardians/guardians-tab";
import { PrototypeNotice } from "./prototype-notice";
import { RecordsTab } from "./records/records-tab";
import { SpecialistOverviewView } from "./specialist-overview/specialist-overview";
import { StatusBadge } from "./status-badge";
import { StudentChip } from "./student-chip";
import { SafetyPanel, TeacherCardView } from "./teacher-card";

const d = vi.students.detail;

/** URL slugs for the 7 tabs (Vietnamese, no internal codes in the address bar). */
export const TAB_SLUGS: Record<StudentTab, string> = {
  overview: "tong-quan",
  guardians: "nguoi-giam-ho",
  external_records: "ho-so-kham",
  development: "danh-gia",
  strengths_needs: "diem-manh",
  history: "lich-su",
  documents: "tai-lieu",
};
const tabFromSlug = (slug: string | null): StudentTab | null =>
  (Object.entries(TAB_SLUGS).find(([, s]) => s === slug)?.[0] as StudentTab | undefined) ?? null;

/**
 * Child detail (T055 prototype, FR-083a): 7 tabs, those without permission are not rendered at all. The Overview tab
 * adapts to the active role — teacher card (FR-083), specialist view (FR-083b), management view with completeness.
 */
export function StudentDetailView({ studentId }: { studentId: string }) {
  const data = useStudentData();
  const { session } = useCurrentSession();
  const role = session.activeRole;
  const { state, retry } = useLoader(() => data.getStudent(studentId));
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const requested = tabFromSlug(params.get("tab"));

  if (state.status === "loading") return <PageSkeleton />;
  if (state.status === "error") return <StudentErrorState message={state.message} onRetry={retry} />;
  const s = state.data;
  const tab: StudentTab = requested && s.tabs.includes(requested) ? requested : "overview";
  const manager = role === "owner" || role === "branch_manager" || role === "admin_staff";
  const canAssign = session.permissions.includes("assignment.manage");
  // T196 (FR-006a): owner / branch manager; the server re-checks rights on BOTH profiles.
  const canMerge = session.permissions.includes("student.merge") && s.status !== "merged";

  return (
    <div className="flex flex-col gap-3">
      <Link
        href="/hoc-sinh"
        className="-my-2 inline-flex min-h-12 w-fit items-center gap-2 text-sm font-semibold text-brand hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {d.back}
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <StudentChip student={s} size="lg" headingLevel={1} />
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <StatusBadge kind="enrollment" value={s.status} />
          {manager ? <span className="text-sm text-ink-muted">{s.branchName}</span> : null}
          {/* Lane E (T156): full bundle of this child (owner / branch manager, re-auth). */}
          {data.kind === "http" ? <FullExportButton studentId={s.id} /> : null}
          {canAssign ? (
            <Button asChild variant="secondary">
              <Link href={`/hoc-sinh/${s.id}/phan-cong`}>
                <UserPlus className="size-5" aria-hidden />
                {d.manageAssignments}
              </Link>
            </Button>
          ) : null}
          {canMerge ? (
            <Button asChild variant="ghost">
              <Link href={`/hoc-sinh/${s.id}/gop-ho-so`}>
                <GitMerge className="size-5" aria-hidden />
                {viMerge.open}
              </Link>
            </Button>
          ) : null}
        </div>
      </header>

      {s.status === "merged" && s.mergedIntoCode ? (
        <Alert tone="info">{format(viMerge.mergedNotice, { code: s.mergedIntoCode })}</Alert>
      ) : null}

      {s.warnings.map((w) => (
        <Alert key={w.code} tone="warning">
          {d.warnings[w.code]}
        </Alert>
      ))}

      <Tabs
        label={d.tabsLabel}
        items={s.tabs.map((k) => ({ key: k, label: d.tabs[k] }))}
        value={tab}
        onChange={(k) => router.replace(`${pathname}?tab=${TAB_SLUGS[k]}`, { scroll: false })}
      >
        {tab === "overview" ? (
          <OverviewTab student={s} role={role} manager={manager} />
        ) : tab === "guardians" ? (
          <GuardiansTab studentId={s.id} />
        ) : data.kind === "http" ? (
          // Lane C (US4/US5/US8): records tabs on the real API; permissions are decided by the server.
          <RecordsTab tab={tab} studentId={s.id} permissions={session.permissions} />
        ) : (
          <EmptyState
            icon={Construction}
            title={d.tabSoon}
            body={format(d.tabSoonBody, { tab: d.tabs[tab] })}
          />
        )}
      </Tabs>

      {/* After the content so the teacher card keeps its first phone screen (FR-083); mock data only. */}
      <PrototypeNotice />
    </div>
  );
}

function OverviewTab({
  student,
  role,
  manager,
}: {
  student: StudentDetail;
  role: string | null;
  manager: boolean;
}) {
  const data = useStudentData();
  const [card, setCard] = useState<TeacherCard | null>(null);
  const [overview, setOverview] = useState<SpecialistOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    data.getTeacherCard(student.id).then(
      (c) => alive && setCard(c),
      (e: Error) => alive && setError(e.message),
    );
    if (role === "specialist" || role === "owner" || role === "branch_manager")
      data.getSpecialistOverview(student.id).then(
        (o) => alive && setOverview(o),
        (e: Error) => alive && role === "specialist" && setOverviewError(e.message),
      );
    return () => {
      alive = false;
    };
  }, [data, student.id, role]);

  // Managers always get the record summary (code, branch, completeness), even when the teacher card cannot load.
  if (error && !manager) return <StudentErrorState message={error} />;
  // Without the teacher card, a specialist sees the overview refusal itself (e.g. "Cần đồng ý của gia đình").
  if (!card && overviewError && !manager) return <StudentErrorState message={overviewError} />;
  if (!card && !error) return <PageSkeleton />;

  // Specialist (FR-083b): safety first, then the planning view; teacher-card lists are inside it.
  if (role === "specialist" && card) {
    return (
      <div className="flex flex-col gap-3">
        <SafetyPanel card={card} />
        {overview ? (
          <SpecialistOverviewView data={overview} missing={student.completeness.missing} />
        ) : overviewError ? (
          <StudentErrorState message={overviewError} />
        ) : (
          <PageSkeleton />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {card ? <TeacherCardView card={card} /> : null}
      {manager ? <ManagementSummary student={student} /> : null}
    </div>
  );
}

function ManagementSummary({ student: s }: { student: StudentDetail }) {
  const c = vi.students.completeness;
  return (
    <section
      aria-labelledby="completeness-title"
      className="grid gap-4 rounded-card border border-line bg-surface p-4 shadow-card lg:grid-cols-2"
    >
      <div className="flex flex-col gap-3">
        <h2 id="completeness-title" className="font-semibold">
          {format(c.label, { done: s.completeness.done, total: s.completeness.total })}
        </h2>
        <CompletenessMeter value={s.completeness} />
        {s.completeness.missing.length ? (
          <div>
            <h3 className="text-sm font-semibold text-ink-muted">{c.missingTitle}</h3>
            <ul className="mt-1 flex flex-col gap-1 text-sm">
              {s.completeness.missing.map((m) => (
                <li key={m.group} className="flex items-center gap-2">
                  <span aria-hidden className="size-1.5 rounded-full bg-warning" />
                  {c.groups[m.group]}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      <dl className="grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-1 text-sm">
        <dt className="text-ink-muted">{vi.students.codeLabel}</dt>
        <dd className="font-medium">{s.studentCode}</dd>
        <dt className="text-ink-muted">{d.branchLabel}</dt>
        <dd>{s.branchName}</dd>
        {s.groupLabel ? (
          <>
            <dt className="text-ink-muted">{d.groupLabel}</dt>
            <dd>{s.groupLabel}</dd>
          </>
        ) : null}
        {s.startsOn ? (
          <>
            <dt className="text-ink-muted">{d.startsOn}</dt>
            <dd>{formatDate(s.startsOn)}</dd>
          </>
        ) : null}
      </dl>
    </section>
  );
}
