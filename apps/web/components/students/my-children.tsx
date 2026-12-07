"use client";

import { StudentErrorState } from "./student-error";
import { HeartHandshake } from "lucide-react";
import type { StudentConsents } from "@/components/students/consent/api";
import { ConsentBadges, PURPOSES } from "@/components/students/consent/consent-section";
import { Alert, EmptyState, PageSkeleton } from "@/components/ui/feedback";
import { useLoader } from "@/lib/use-loader";
import { format } from "@/messages/vi";
import { viAccess } from "@/messages/vi-access";
import { type MyChild, type MyChildren, linksApi } from "./guardians/links-api";
import { SyntheticLabel } from "./synthetic-label";

const t = viAccess.myChildren;

/** GET /me/children consent codes → the shape the shared consent badges read. */
export function consentBadgeStates(c: MyChild["consentStates"]): StudentConsents["states"] {
  return Object.fromEntries(PURPOSES.map((p) => [p, { state: c[p] ?? "none" }])) as StudentConsents["states"];
}

/**
 * "Con của tôi" (T120, FR-029): only children whose link the center has VERIFIED, with the minimal P0 fields the API
 * returns (name, branch, status, assignees, consent states). Links still pending show "Đang chờ trung tâm xác minh"
 * and no child data at all.
 */
export function MyChildrenView() {
  const { state, retry } = useLoader(() => linksApi.myChildren());
  if (state.status === "loading") return <PageSkeleton />;
  if (state.status === "error") return <StudentErrorState message={state.message} onRetry={retry} />;
  return <MyChildrenContent data={state.data} />;
}

/** Pure render (unit-tested without the API). */
export function MyChildrenContent({ data }: { data: MyChildren }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-muted">{t.intro}</p>
      {data.pendingLinks > 0 ? (
        <Alert tone="info" title={t.pending}>
          {format(t.pendingBody, { count: String(data.pendingLinks) })}
        </Alert>
      ) : null}
      {data.items.length === 0 ? (
        <EmptyState icon={HeartHandshake} title={t.empty} body={t.emptyBody} />
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {data.items.map((c) => (
            <ChildCard key={c.studentId} child={c} />
          ))}
        </ul>
      )}
    </div>
  );
}

function ChildCard({ child: c }: { child: MyChild }) {
  return (
    <li className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold break-words">{c.displayName}</h2>
        {c.isSynthetic ? <SyntheticLabel /> : null}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {c.preferredName ? (
          <>
            <dt className="text-ink-muted">{t.preferred}</dt>
            <dd>{c.preferredName}</dd>
          </>
        ) : null}
        <dt className="text-ink-muted">{t.branch}</dt>
        <dd>{c.branchName}</dd>
        <dt className="text-ink-muted">{t.status}</dt>
        <dd>{t.statusLabel[c.status]}</dd>
        <dt className="text-ink-muted">{t.assignees}</dt>
        <dd>
          {c.assignees.length
            ? c.assignees.map((a) => `${a.displayName} (${t.careRole[a.careRole] ?? a.careRole})`).join(", ")
            : t.noAssignees}
        </dd>
      </dl>
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">{t.consents}</h3>
        <ConsentBadges states={consentBadgeStates(c.consentStates)} />
      </section>
    </li>
  );
}
