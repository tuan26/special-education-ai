import {
  HandHeart,
  Heart,
  History,
  LifeBuoy,
  Rocket,
  ShieldAlert,
  Sparkles,
  Sprout,
  Star,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Alert } from "@/components/ui/feedback";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import type { ProfileItem, TeacherCard } from "@/lib/students/types";
import { format, vi } from "@/messages/vi";
import { SourceBadge } from "./source-badge";

const c = vi.students.card;

/**
 * "Thẻ trẻ" (T066, FR-083, FQ-1, SC-006): everything a teacher needs without opening a tab — safety notes first and
 * highlighted, then the 3 most important sections (interests, strengths, support needs), which fit with the safety
 * notes on the first screen of a 360x740 phone; helpful supports, motivators, approaches already used, who is in
 * charge, recommendations the lead specialist shared (FR-033c) and the development domains that have information
 * follow below (they may scroll). Data comes from `GET /students/{id}/teacher-card`.
 */
export function TeacherCardView({ card, showSafety = true }: { card: TeacherCard; showSafety?: boolean }) {
  const hidden = card.profileVisible === false;
  const more = (k: keyof NonNullable<TeacherCard["counts"]>, shown: number) =>
    Math.max(0, (card.counts?.[k] ?? shown) - shown);
  return (
    <div className="flex flex-col gap-2 sm:gap-3">
      {showSafety && !hidden ? <SafetyPanel card={card} /> : null}
      {hidden ? <Alert tone="info">{c.profileHidden}</Alert> : <KeyItems card={card} />}

      <div className="grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">
        {hidden ? null : (
          <>
            <Section icon={Heart} title={c.interestsTitle} tone="brand">
              <Items
                items={card.interests}
                more={more("interests", card.interests.length)}
                render={(i) => <InterestText item={i} />}
              />
            </Section>
            <Section icon={Star} title={c.strengthsTitle} tone="brand">
              <Items items={card.strengths} more={more("strengths", card.strengths.length)} />
            </Section>
            <Section icon={LifeBuoy} title={c.needsTitle} tone="info">
              <Items items={card.supportNeeds} />
            </Section>
            <Section icon={HandHeart} title={c.helpfulTitle} tone="success">
              <Items
                items={card.helpfulSupports}
                more={more("helpfulSupports", card.helpfulSupports.length)}
                render={(i) => (
                  <>
                    {i.content}
                    {typeof i.details?.context === "string" ? (
                      <span className="text-ink-muted"> — {i.details.context}</span>
                    ) : null}
                  </>
                )}
              />
            </Section>
            <Section icon={Rocket} title={c.motivatorsTitle} tone="brand">
              <Items items={card.motivators} more={more("motivators", card.motivators.length)} />
            </Section>
            <Section icon={History} title={c.approachesTitle} tone="neutral">
              <Items
                items={card.appliedApproaches}
                more={more("appliedApproaches", card.appliedApproaches.length)}
                render={(i) => (
                  <>
                    {i.content}
                    {typeof i.details?.resultNote === "string" ? (
                      <span className="text-ink-muted"> — “{i.details.resultNote}”</span>
                    ) : null}
                  </>
                )}
              />
            </Section>
          </>
        )}
        <Section icon={Users} title={c.assigneesTitle} tone="neutral">
          {card.assignees.length ? (
            <ul className="flex flex-col gap-1 text-sm">
              {card.assignees.map((a) => (
                <li key={a.membershipId}>
                  <span className="font-medium">{a.displayName}</span>
                  <span className="text-ink-muted"> · {vi.students.careRole[a.careRole]}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">{vi.students.list.noAssignee}</p>
          )}
          {card.primaryContactName ? (
            <p className="mt-2 text-sm">
              <span className="text-ink-muted">{c.contactTitle}: </span>
              {card.primaryContactName}
            </p>
          ) : null}
        </Section>
        {hidden ? null : (
          <>
            <Section icon={Sparkles} title={c.recommendationsTitle} tone="neutral">
              {card.sharedRecommendations.length ? (
                <ul className="flex flex-col gap-2 text-sm">
                  {card.sharedRecommendations.map((r) => (
                    <li key={r.text}>
                      <p>{r.text}</p>
                      <p className="text-xs text-ink-muted">
                        {format(c.recommendationFrom, {
                          facility: r.facilityName,
                          date: formatDate(r.examinedOn),
                        })}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-muted">{c.recommendationsNone}</p>
              )}
            </Section>
            {card.developmentDomains ? (
              <Section icon={Sprout} title={c.domainsTitle} tone="neutral">
                {card.developmentDomains.length ? (
                  <ul className="flex flex-col gap-1.5 text-sm">
                    {card.developmentDomains.map((dm) => (
                      <li key={dm.domainCode}>
                        <span className="font-medium">{vi.students.specialist.domains[dm.domainCode]}</span>
                        {dm.dataState !== "has_data" ? (
                          <span className="text-ink-muted"> — {vi.students.dataState[dm.dataState]}</span>
                        ) : null}
                        {dm.doesWell ? (
                          <span className="block text-ink-muted">
                            {vi.students.specialist.doesWell}: {dm.doesWell}
                          </span>
                        ) : null}
                        {dm.difficulties ? (
                          <span className="block text-ink-muted">
                            {vi.students.specialist.difficulties}: {dm.difficulties}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-ink-muted">{c.domainsNone}</p>
                )}
              </Section>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Phone only (plan.md "Ghi chú triển khai", Lane A đợt 2): FR-083 asks for one screen; on a 360x740 phone the safety
 * notes plus the 3 most important items — the top interest, top strength and first support need — must be visible
 * without scrolling. The full sections (with sources) follow and may scroll; from `sm` up every section is visible.
 */
function KeyItems({ card }: { card: TeacherCard }) {
  const rows = [
    { label: c.interestsTitle, item: card.interests[0] },
    { label: c.strengthsTitle, item: card.strengths[0] },
    { label: c.needsTitle, item: card.supportNeeds[0] },
  ];
  return (
    <section
      aria-labelledby="key-items-title"
      className="rounded-card border border-line bg-surface px-3 py-2 shadow-card sm:hidden"
    >
      <h2 id="key-items-title" className="sr-only">
        {c.keyItemsTitle}
      </h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-sm">
        {rows.map((r) => (
          <div key={r.label} className="contents">
            <dt className="font-semibold text-ink-muted">{r.label}</dt>
            <dd className="line-clamp-2">{r.item?.content ?? c.empty}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Safety notes: always first, red outline + icon + words; "Không có lưu ý" differs from "Chưa có thông tin". */
export function SafetyPanel({
  card,
}: {
  card: Pick<TeacherCard, "safetyNotes" | "safetyState" | "hasRestrictedGuardian">;
}) {
  return (
    <section
      aria-labelledby="safety-title"
      className={cn(
        "rounded-card border-2 px-3 py-2 sm:p-3",
        card.safetyState === "has_data" ? "border-danger bg-danger-soft" : "border-line bg-surface",
      )}
    >
      <h2 id="safety-title" className="flex items-center gap-2 text-base font-bold text-danger">
        <ShieldAlert className="size-5" aria-hidden />
        {c.safetyTitle}
        {card.safetyNotes.length ? <span className="font-semibold">({card.safetyNotes.length})</span> : null}
      </h2>
      {card.safetyState === "has_data" ? (
        <ul className="mt-1.5 flex flex-col gap-1.5">
          {card.safetyNotes.map((n) => (
            <li
              key={n.id}
              className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-medium text-ink"
            >
              <span>{n.content}</span>
              <SourceBadge code={n.sourceCode} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-ink">
          {card.safetyState === "none_confirmed" ? c.safetyNone : c.safetyNoData}
        </p>
      )}
      {card.hasRestrictedGuardian ? (
        <p className="mt-2 border-t border-danger/30 pt-2 text-sm font-medium text-ink">
          {c.restrictedContact}
        </p>
      ) : null}
    </section>
  );
}

const TONES = {
  brand: "text-brand",
  info: "text-info",
  success: "text-success",
  neutral: "text-ink-muted",
} as const;

function Section({
  icon: Icon,
  title,
  tone,
  children,
}: {
  icon: LucideIcon;
  title: string;
  tone: keyof typeof TONES;
  children: ReactNode;
}) {
  return (
    <section className="rounded-card border border-line bg-surface px-3 py-2 shadow-card sm:p-3">
      <h2 className={cn("mb-1 flex items-center gap-2 text-sm font-bold", TONES[tone])}>
        <Icon className="size-4" aria-hidden />
        <span className="text-ink">{title}</span>
      </h2>
      {children}
    </section>
  );
}

function Items({
  items,
  render,
  more = 0,
}: {
  items: ProfileItem[];
  render?: (i: ProfileItem) => ReactNode;
  /** Items not shown (top 3 only, FR-083). */
  more?: number;
}) {
  if (!items.length) return <p className="text-sm text-ink-muted">{c.empty}</p>;
  return (
    <>
      <ul className="flex flex-col gap-1 text-sm">
        {items.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>{render ? render(i) : i.content}</span>
            <SourceBadge code={i.sourceCode} />
          </li>
        ))}
      </ul>
      {more > 0 ? <p className="mt-1 text-xs text-ink-muted">{format(c.more, { count: more })}</p> : null}
    </>
  );
}

function InterestText({ item }: { item: ProfileItem }) {
  const veryMuch = item.details?.level === "very_much";
  const reward = item.details?.usedAsReward === true;
  return (
    <>
      {item.content}
      {veryMuch || reward ? (
        <span className="text-ink-muted">
          {" "}
          ({[veryMuch ? c.veryMuch : null, reward ? c.usedAsReward : null].filter(Boolean).join(", ")})
        </span>
      ) : null}
    </>
  );
}
