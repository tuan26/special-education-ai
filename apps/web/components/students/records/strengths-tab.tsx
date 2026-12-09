"use client";

import { StudentErrorState } from "../student-error";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, PageSkeleton } from "@/components/ui/feedback";
import { SelectField } from "@/components/ui/field";
import { formatDate } from "@/lib/format";
import { toApiError } from "@/lib/forms";
import { useLoader } from "@/lib/use-loader";
import { vi } from "@/messages/vi";
import { QuickAddSheet } from "../quick-add-sheet";
import { NeedsReviewBadge, SafetyActions } from "../safety-review/safety-review";
import { SourceBadge } from "../source-badge";
import { type ItemView, type ItemsResponse, recordsApi } from "./api";

const t = vi.students.records.items;
type Section = ItemsResponse["sections"][number]["sectionCode"];
const KIND_OF: Record<Section, ItemView["kind"]> = {
  safety_notes: "safety_note",
  strengths: "strength",
  interests: "interest",
  motivators: "motivator",
  support_needs: "support_need",
  helpful_supports: "helpful_support",
  applied_approaches: "applied_approach",
  environment_factors: "environment_factor",
  family_priorities: "family_priority",
};
const ORDER: Section[] = [
  "safety_notes",
  "strengths",
  "interests",
  "motivators",
  "support_needs",
  "helpful_supports",
  "applied_approaches",
  "environment_factors",
  "family_priorities",
];
const SETTABLE = ["unknown", "not_assessed", "no_data"] as const;

/**
 * Tab "Điểm mạnh và nhu cầu hỗ trợ" (T112, FR-039 → FR-040b, FR-043, FR-044, FR-018c): safety notes first, each
 * section with its explicit state (never guessed), sources on every entry, quick add for assigned staff, "không còn
 * đúng" instead of delete, family-sensitive entries marked (teachers never receive them), essential-safety review.
 */
export function StrengthsTab({ studentId }: { studentId: string }) {
  const { state, retry, reload } = useLoader(() => recordsApi.listItems(studentId));
  const [error, setError] = useState<string | null>(null);

  if (state.status === "loading") return <PageSkeleton />;
  if (state.status === "error") return <StudentErrorState message={state.message} onRetry={retry} />;
  const { items, sections, permissions } = state.data;
  const stateOf = new Map(sections.map((s) => [s.sectionCode, s.state]));
  const visibleSections = ORDER.filter((s) => stateOf.has(s));

  async function act(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await reload();
    } catch (e) {
      setError(toApiError(e).message);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {permissions.quickAdd ? <QuickAddSheet studentId={studentId} onAdded={reload} /> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {visibleSections.map((section) => {
        const list = items.filter((i) => i.kind === KIND_OF[section]);
        const sectionState = stateOf.get(section)!;
        return (
          <section
            key={section}
            aria-labelledby={`sec-${section}`}
            className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4 shadow-card"
          >
            <div className="flex flex-wrap items-center gap-2">
              <h2 id={`sec-${section}`} className="flex-1 font-semibold">
                {t.sections[section]}
              </h2>
              <Badge tone={sectionState === "has_data" ? "success" : "neutral"}>
                {t.sectionStates[sectionState]}
              </Badge>
            </div>
            {list.length ? (
              <ul className="flex flex-col gap-2">
                {list.map((i) => (
                  <li
                    key={i.id}
                    className="flex flex-col gap-1 border-t border-line pt-2 first:border-0 first:pt-0"
                  >
                    <p className={i.kind === "safety_note" ? "font-medium" : undefined}>{i.content}</p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      <SourceBadge code={i.sourceCode} />
                      <span>{formatDate(i.recordedOn)}</span>
                      {i.essentialSafety ? (
                        <Badge tone="danger">{vi.students.records.safety.essential}</Badge>
                      ) : null}
                      <NeedsReviewBadge item={i} />
                      {i.familySensitive ? <Badge tone="info">{t.familySensitive}</Badge> : null}
                      {i.sharedWithTeachers ? <Badge tone="info">{t.sharedWithTeachers}</Badge> : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {permissions.editItems && !i.reviewStatus ? (
                        <Button
                          variant="secondary"
                          onClick={() => act(() => recordsApi.endItem(i.id, i.version))}
                        >
                          {t.end}
                        </Button>
                      ) : null}
                      {permissions.shareFamilyPriority && i.kind === "family_priority" ? (
                        <Button
                          variant="secondary"
                          onClick={() =>
                            act(() => recordsApi.shareFamilyPriority(i.id, !i.sharedWithTeachers, i.version))
                          }
                        >
                          {i.sharedWithTeachers ? t.unshare : t.shareWithTeachers}
                        </Button>
                      ) : null}
                      <SafetyActions
                        item={i}
                        canMark={permissions.markEssentialSafety}
                        canDecide={permissions.decideConsentReview}
                        onChanged={reload}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : permissions.editItems ? (
              <div className="flex flex-wrap items-end gap-2">
                <SelectField
                  label={t.setState}
                  value={sectionState === "has_data" ? "no_data" : sectionState}
                  onChange={(e) =>
                    void act(() => recordsApi.setSectionState(studentId, section, e.target.value))
                  }
                  options={[
                    ...SETTABLE.map((s) => ({ value: s, label: t.sectionStates[s] })),
                    ...(section === "safety_notes"
                      ? [{ value: "none_confirmed", label: t.sectionStates.none_confirmed }]
                      : []),
                  ]}
                />
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
