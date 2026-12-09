import { CheckCircle2, ChevronDown, CircleDashed } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import type {
  Completeness,
  DataState,
  ProfileItem,
  SourceCode,
  SpecialistOverview,
} from "@/lib/students/types";
import { format, vi } from "@/messages/vi";
import { SourceBadge } from "../source-badge";
import { StatusBadge } from "../status-badge";

/** Vietnamese label of an external record type code (never the raw code on screen). */
const recordTypeLabel = (code: string) =>
  (vi.students.records.external.recordTypes as Record<string, string>)[code] ?? code;

const t = vi.students.specialist;
const STATE_TONE: Record<DataState, "success" | "neutral" | "warning" | "info"> = {
  has_data: "success",
  unknown: "warning",
  not_assessed: "info",
  no_data: "neutral",
};

/**
 * Specialist view of the Overview tab (T181 prototype, FR-083b): one screen gathering what is needed to plan support
 * (and later the IEP in 004) — 9 development domains, prior educational assessments, external records (metadata only),
 * strengths and needs, family wishes, approaches already used. Each part opens on tap. No new tab, no new permission.
 */
export function SpecialistOverviewView({
  data,
  missing = [],
}: {
  data: SpecialistOverview;
  /** Completeness groups the viewer may see (GET /students/{id} `completeness.missing`). */
  missing?: Completeness["missing"];
}) {
  const withData = data.domains.filter((d) => d.dataState === "has_data").length;
  const iep = [
    { key: "domains", ok: withData >= 3 },
    {
      key: "assessment",
      ok:
        data.priorAssessments.length > 0 ||
        data.externalAssessments.some((e) => e.verificationStatus === "verified"),
    },
    { key: "strengths", ok: data.strengths.length > 0 },
    { key: "needs", ok: data.supportNeeds.length > 0 },
    { key: "family", ok: data.familyPriorities.length > 0 },
  ] as const;
  const emptyDomains = data.domains.filter((d) => d.dataState !== "has_data");
  const history = [
    ...data.priorAssessments.map((p) => ({
      id: p.id,
      date: p.assessedOn,
      kind: t.historyPrior,
      who: p.assessorName,
      detail: p.summary,
      status: null,
      source: p.sourceCode as SourceCode | null,
    })),
    ...data.externalAssessments.map((e) => ({
      id: e.id,
      date: e.examinedOn,
      kind: recordTypeLabel(e.recordType),
      who: e.facilityName,
      detail: null,
      status: e.verificationStatus,
      source: "N1_EXTERNAL_PROFESSIONAL" as SourceCode | null,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const sourceCounts = new Map<SourceCode, number>();
  for (const code of [
    ...data.domains.map((d) => d.sourceCode),
    ...[...data.strengths, ...data.supportNeeds, ...data.familyPriorities, ...data.appliedApproaches].map(
      (i) => i.sourceCode,
    ),
    ...data.priorAssessments.map((p) => p.sourceCode),
  ])
    if (code) sourceCounts.set(code, (sourceCounts.get(code) ?? 0) + 1);
  return (
    <section aria-labelledby="specialist-title" className="flex flex-col gap-3">
      <div>
        <h2 id="specialist-title" className="text-lg font-bold">
          {t.title}
        </h2>
        <p className="text-sm text-ink-muted">{t.intro}</p>
      </div>

      <Part
        title={t.iepTitle}
        summary={format(t.iepSummary, { done: iep.filter((i) => i.ok).length, total: iep.length })}
        open
      >
        <p className="mb-2 text-sm text-ink-muted">{t.iepIntro}</p>
        <ul className="flex flex-col gap-1.5 text-sm">
          {iep.map((i) => (
            <li key={i.key} className="flex items-start gap-2">
              {i.ok ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              ) : (
                <CircleDashed className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              )}
              <span>
                {t.iepItems[i.key]}
                <span className={i.ok ? "text-success" : "font-medium text-warning"}>
                  {" "}
                  — {i.ok ? t.iepReady : t.iepMissing}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Part>

      <Part title={t.missingTitle} summary={String(missing.length + emptyDomains.length)}>
        {missing.length || emptyDomains.length ? (
          <div className="flex flex-col gap-3 text-sm">
            {missing.length ? (
              <ul className="flex flex-col gap-1">
                {missing.map((m) => (
                  <li key={m.group} className="flex items-center gap-2">
                    <span aria-hidden className="size-1.5 rounded-full bg-warning" />
                    {vi.students.completeness.groups[m.group]}
                  </li>
                ))}
              </ul>
            ) : null}
            {emptyDomains.length ? (
              <div>
                <h4 className="mb-1 font-semibold text-ink-muted">{t.missingDomains}</h4>
                <ul className="flex flex-wrap gap-2">
                  {emptyDomains.map((d) => (
                    <li key={d.domainCode}>
                      <Badge tone={STATE_TONE[d.dataState]}>
                        {t.domains[d.domainCode]}: {vi.students.dataState[d.dataState].toLowerCase()}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-ink-muted">{t.missingNone}</p>
        )}
      </Part>

      <Part title={t.domainsTitle} summary={format(t.domainsSummary, { count: withData })} open>
        <ul className="flex flex-col divide-y divide-line">
          {data.domains.map((d) => (
            <li key={d.domainCode} className="flex flex-col gap-1 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{t.domains[d.domainCode]}</span>
                <Badge tone={STATE_TONE[d.dataState]}>{vi.students.dataState[d.dataState]}</Badge>
              </div>
              {d.dataState === "has_data" ? (
                <div className="flex flex-col gap-0.5 text-sm">
                  {d.currentDescription ? <p>{d.currentDescription}</p> : null}
                  {d.doesWell ? (
                    <p>
                      <span className="text-ink-muted">{t.doesWell}: </span>
                      {d.doesWell}
                    </p>
                  ) : null}
                  {d.difficulties ? (
                    <p>
                      <span className="text-ink-muted">{t.difficulties}: </span>
                      {d.difficulties}
                    </p>
                  ) : null}
                  <p className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                    {d.sourceCode ? <SourceBadge code={d.sourceCode} /> : null}
                    {d.recordedOn ? format(t.recordedOn, { date: formatDate(d.recordedOn) }) : null}
                  </p>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </Part>

      <Part title={t.historyTitle} summary={String(history.length)}>
        {history.length ? (
          <>
            <ol className="flex flex-col gap-3">
              {history.map((h) => (
                <li key={h.id} className="flex flex-col gap-1 border-l-2 border-line pl-3 text-sm">
                  <span className="text-xs font-semibold text-ink-muted">{formatDate(h.date)}</span>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{h.kind}</span>
                    {h.status ? <StatusBadge kind="verification" value={h.status} /> : null}
                  </span>
                  <span className="text-ink-muted">{h.who}</span>
                  {h.detail ? <span>{h.detail}</span> : null}
                  {h.source ? (
                    <span>
                      <SourceBadge code={h.source} />
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
            {data.externalAssessments.length ? (
              <p className="mt-2 text-xs text-ink-muted">{t.externalHint}</p>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-ink-muted">{t.historyNone}</p>
        )}
      </Part>

      <Part title={t.strengthsNeedsTitle} summary={String(data.strengths.length + data.supportNeeds.length)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <ItemList title={vi.students.card.strengthsTitle} items={data.strengths} />
          <ItemList title={vi.students.card.needsTitle} items={data.supportNeeds} />
        </div>
      </Part>

      <Part title={t.familyTitle} summary={String(data.familyPriorities.length)}>
        {data.familyPriorities.length ? (
          <ol className="flex flex-col gap-2 text-sm">
            {data.familyPriorities.map((f) => (
              <li key={f.id} className="flex flex-col gap-0.5">
                <span className="text-xs font-semibold text-ink-muted">
                  {format(t.priority, { rank: Number(f.details?.rank ?? 0) || "–" })}
                </span>
                <span>{f.content}</span>
                <span>
                  <SourceBadge code={f.sourceCode} />
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-ink-muted">{t.familyNone}</p>
        )}
      </Part>

      <Part title={t.approachesTitle} summary={String(data.appliedApproaches.length)}>
        {data.appliedApproaches.length ? (
          <>
            <ul className="flex flex-col gap-3 text-sm">
              {data.appliedApproaches.map((a) => {
                const place = a.details?.place as keyof typeof t.place | undefined;
                return (
                  <li key={a.id} className="flex flex-col gap-0.5">
                    <span className="font-medium">{a.content}</span>
                    <span className="text-ink-muted">
                      {[
                        place ? t.place[place] : null,
                        typeof a.details?.period === "string" ? a.details.period : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {typeof a.details?.resultNote === "string" ? <span>“{a.details.resultNote}”</span> : null}
                    <span>
                      <SourceBadge code={a.sourceCode} />
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-xs text-ink-muted">{t.approachesNote}</p>
          </>
        ) : (
          <p className="text-sm text-ink-muted">{t.approachesNone}</p>
        )}
      </Part>
      <Part title={t.sourcesTitle} summary={String(sourceCounts.size)}>
        <p className="mb-2 text-sm text-ink-muted">{t.sourcesIntro}</p>
        <ul className="flex flex-col gap-1.5 text-sm">
          {[...sourceCounts.entries()].map(([code, count]) => (
            <li key={code} className="flex items-center justify-between gap-2">
              <SourceBadge code={code} />
              <span className="text-ink-muted">{format(t.sourceCount, { count })}</span>
            </li>
          ))}
        </ul>
      </Part>

      <Part title={t.updatesTitle} summary={String(data.recentUpdates.length)}>
        {data.recentUpdates.length ? (
          <ul className="flex flex-col gap-2 text-sm">
            {data.recentUpdates.map((u) => (
              <li key={u.id} className="flex flex-col gap-0.5">
                <span>{u.summary}</span>
                <span className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  {format(t.updateBy, { name: u.actorName, date: formatDate(u.at) })}
                  {u.sourceCode ? <SourceBadge code={u.sourceCode} /> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">{t.updatesNone}</p>
        )}
      </Part>
    </section>
  );
}

function Part({
  title,
  summary,
  open,
  children,
}: {
  title: string;
  summary: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="group rounded-card border border-line bg-surface shadow-card">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
        <h3 className="font-semibold">{title}</h3>
        <span className="flex shrink-0 items-center gap-2 text-sm text-ink-muted">
          {summary}
          <ChevronDown className="size-5 transition-transform group-open:rotate-180" aria-hidden />
        </span>
      </summary>
      <div className="border-t border-line px-4 py-3">{children}</div>
    </details>
  );
}

function ItemList({ title, items }: { title: string; items: ProfileItem[] }) {
  return (
    <div>
      <h4 className="mb-1 text-sm font-semibold text-ink-muted">{title}</h4>
      {items.length ? (
        <ul className="flex flex-col gap-1.5 text-sm">
          {items.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{i.content}</span>
              <SourceBadge code={i.sourceCode} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">{vi.students.card.empty}</p>
      )}
    </div>
  );
}
