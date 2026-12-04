import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import type { DataState, ProfileItem, SpecialistOverview } from "@/lib/students/types";
import { format, vi } from "@/messages/vi";
import { SourceBadge } from "../source-badge";
import { StatusBadge } from "../status-badge";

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
export function SpecialistOverviewView({ data }: { data: SpecialistOverview }) {
  const withData = data.domains.filter((d) => d.dataState === "has_data").length;
  return (
    <section aria-labelledby="specialist-title" className="flex flex-col gap-3">
      <div>
        <h2 id="specialist-title" className="text-lg font-bold">
          {t.title}
        </h2>
        <p className="text-sm text-ink-muted">{t.intro}</p>
      </div>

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

      <Part title={t.priorTitle} summary={String(data.priorAssessments.length)}>
        {data.priorAssessments.length ? (
          <ul className="flex flex-col gap-3">
            {data.priorAssessments.map((p) => (
              <li key={p.id} className="flex flex-col gap-1 text-sm">
                <p className="font-medium">
                  {p.assessorName} · {formatDate(p.assessedOn)}
                </p>
                {p.toolName ? <p className="text-ink-muted">{p.toolName}</p> : null}
                <p>{p.summary}</p>
                <span>
                  <SourceBadge code={p.sourceCode} />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">{t.priorNone}</p>
        )}
      </Part>

      <Part title={t.externalTitle} summary={String(data.externalAssessments.length)}>
        {data.externalAssessments.length ? (
          <>
            <ul className="flex flex-col gap-2">
              {data.externalAssessments.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    <span className="font-medium">{e.recordType}</span>
                    <span className="text-ink-muted">
                      {" "}
                      · {e.facilityName} · {formatDate(e.examinedOn)}
                    </span>
                  </span>
                  <StatusBadge kind="verification" value={e.verificationStatus} />
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-ink-muted">{t.externalHint}</p>
          </>
        ) : (
          <p className="text-sm text-ink-muted">{t.externalNone}</p>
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
