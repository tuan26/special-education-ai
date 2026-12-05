import {
  HandHeart,
  Heart,
  History,
  LifeBuoy,
  Rocket,
  ShieldAlert,
  Sparkles,
  Star,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import type { ProfileItem, TeacherCard } from "@/lib/students/types";
import { format, vi } from "@/messages/vi";
import { SourceBadge } from "./source-badge";

const c = vi.students.card;

/**
 * "Thẻ trẻ" (T066 prototype, FR-083, SC-006): everything a teacher needs without opening a tab (founder 2026-12-04: 8 contents) —
 * safety notes first and highlighted, interests, strengths, motivators, support needs, supports that helped, approaches
 * already used, recommendations the lead specialist shared, plus who is in charge. Shared recommendations only ever show text the lead specialist chose to share (FR-033c).
 */
export function TeacherCardView({ card, showSafety = true }: { card: TeacherCard; showSafety?: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      {showSafety ? <SafetyPanel card={card} /> : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Section icon={Heart} title={c.interestsTitle} tone="brand">
          <Items items={card.interests} render={(i) => <InterestText item={i} />} />
        </Section>
        <Section icon={Star} title={c.strengthsTitle} tone="brand">
          <Items items={card.strengths} />
        </Section>
        <Section icon={Rocket} title={c.motivatorsTitle} tone="brand">
          <Items items={card.motivators} />
        </Section>
        <Section icon={LifeBuoy} title={c.needsTitle} tone="info">
          <Items items={card.supportNeeds} />
        </Section>
        <Section icon={HandHeart} title={c.helpfulTitle} tone="success">
          <Items
            items={card.helpfulSupports}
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
        <Section icon={History} title={c.approachesTitle} tone="neutral">
          <Items
            items={card.appliedApproaches}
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
      </div>
    </div>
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
        "rounded-card border-2 p-3",
        card.safetyState === "has_data" ? "border-danger bg-danger-soft" : "border-line bg-surface",
      )}
    >
      <h2 id="safety-title" className="flex items-center gap-2 text-base font-bold text-danger">
        <ShieldAlert className="size-5" aria-hidden />
        {c.safetyTitle}
        {card.safetyNotes.length ? <span className="font-semibold">({card.safetyNotes.length})</span> : null}
      </h2>
      {card.safetyState === "has_data" ? (
        <ul className="mt-2 flex flex-col gap-2">
          {card.safetyNotes.map((n) => (
            <li key={n.id} className="flex flex-col gap-0.5 text-sm font-medium text-ink">
              <span>{n.content}</span>
              <span>
                <SourceBadge code={n.sourceCode} />
              </span>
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
    <section className="rounded-card border border-line bg-surface p-3 shadow-card">
      <h2 className={cn("mb-1.5 flex items-center gap-2 text-sm font-bold", TONES[tone])}>
        <Icon className="size-4" aria-hidden />
        <span className="text-ink">{title}</span>
      </h2>
      {children}
    </section>
  );
}

function Items({ items, render }: { items: ProfileItem[]; render?: (i: ProfileItem) => ReactNode }) {
  if (!items.length) return <p className="text-sm text-ink-muted">{c.empty}</p>;
  return (
    <ul className="flex flex-col gap-1.5 text-sm">
      {items.map((i) => (
        <li key={i.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span>{render ? render(i) : i.content}</span>
          <SourceBadge code={i.sourceCode} />
        </li>
      ))}
    </ul>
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
