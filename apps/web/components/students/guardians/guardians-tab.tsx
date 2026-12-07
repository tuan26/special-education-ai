"use client";

import { StudentErrorState } from "../student-error";
import { useState, type ReactNode } from "react";
import { Ban, Phone, ShieldCheck, ShieldQuestion, Smartphone, Star, UserRound } from "lucide-react";
import { ConsentSection, canConsent, usePermissions } from "@/components/students/consent/consent-section";
import { IntakeFlow } from "@/components/students/intake-flow";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState, PageSkeleton } from "@/components/ui/feedback";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import type { GuardianRelationship } from "@/lib/students/types";
import { STUDENT_DATA_KIND, useStudentData } from "@/lib/students/use-student-data";
import { useLoader } from "@/lib/use-loader";
import { format, vi } from "@/messages/vi";
import { viConsent } from "@/messages/vi-consent";
import { StatusBadge } from "../status-badge";
import { AccountLinksSection, useLinkPermissions } from "./links-section";
import { RelationshipEdit } from "./relationship-edit";

const g = vi.students.guardians;

/** "+84900000101" → "0900 000 101" (Vietnamese reading habit). */
const phoneDisplay = (e164: string) => {
  const local = e164.replace(/^\+84/, "0");
  return local.replace(/^(\d{4})(\d{3})(\d+)$/, "$1 $2 $3");
};

/**
 * "Người giám hộ" tab (T119 prototype, FR-084): every relationship shows its verification state in words and an icon,
 * "Hạn chế" relationships carry the "do not share" warning (FR-013), app account links show their own state.
 */
export function GuardiansTab({ studentId }: { studentId: string }) {
  const data = useStudentData();
  const { state, retry, reload } = useLoader(() => data.listGuardians(studentId));
  const perms = usePermissions();
  const linkPerms = useLinkPermissions();
  const [intake, setIntake] = useState<GuardianRelationship | null>(null);
  const [consentKey, setConsentKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  if (state.status === "loading") return <PageSkeleton />;
  if (state.status === "error") return <StudentErrorState message={state.message} onRetry={retry} />;
  if (!state.data.length) return <EmptyState icon={UserRound} title={g.empty} body={g.emptyBody} />;
  // US3 (T081/T082): the intake button only for roles that may both verify and record consent (owner / branch manager).
  // The consent part talks to the real API only; the mock demo data (prototype) has no consent records.
  const live = STUDENT_DATA_KIND === "http";
  const canIntake = live && perms.verifyRelationship && perms.recordConsent;
  return (
    <div className="flex flex-col gap-4">
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      <ul className="grid gap-3 lg:grid-cols-2">
        {state.data.map((r) => (
          <GuardianCard
            key={r.id}
            r={r}
            links={
              live ? (
                <AccountLinksSection
                  relationship={r}
                  onChanged={(msg) => {
                    setNotice(msg);
                    void reload();
                  }}
                />
              ) : undefined
            }
            edit={
              live && linkPerms.manage && r.status !== "ended" ? (
                <RelationshipEdit
                  relationship={r}
                  onSaved={(msg) => {
                    setNotice(msg);
                    setConsentKey((k) => k + 1);
                    void reload();
                  }}
                />
              ) : undefined
            }
            onIntake={
              canIntake && r.status === "active" && r.hasConsentAuthority && !canConsent(r)
                ? () => setIntake(r)
                : undefined
            }
          />
        ))}
      </ul>
      {live ? (
        <ConsentSection studentId={studentId} relationships={state.data} refreshKey={consentKey} />
      ) : null}
      {intake ? (
        <IntakeFlow
          studentId={studentId}
          relationship={intake}
          onClose={() => setIntake(null)}
          onDone={() => {
            setIntake(null);
            setNotice(viConsent.intake.done);
            setConsentKey((k) => k + 1);
            void reload();
          }}
        />
      ) : null}
    </div>
  );
}

function GuardianCard({
  r,
  onIntake,
  links,
  edit,
}: {
  r: GuardianRelationship;
  onIntake?: () => void;
  /** Lane H: "Sửa quan hệ" (PATCH with optimistic version), live API + guardian.manage only. */
  edit?: ReactNode;
  /** Lane E (T119): live account-link section; the static list below stays for the synthetic prototype. */
  links?: ReactNode;
}) {
  const restricted = r.status === "restricted";
  const verified = r.verificationStatus === "verified";
  return (
    <li
      className={cn(
        "flex flex-col gap-3 rounded-card border bg-surface p-4 shadow-card",
        restricted ? "border-2 border-danger" : "border-line",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold break-words">{r.guardian.fullName}</h3>
          <p className="text-sm text-ink-muted">
            {vi.students.relation[r.relationType]}
            {r.isPrimaryContact ? (
              <span className="ml-2 inline-flex items-center gap-1 font-medium text-brand">
                <Star className="size-3.5" aria-hidden />
                {g.primary}
              </span>
            ) : null}
          </p>
        </div>
        <StatusBadge kind="relation" value={r.status} />
      </div>

      {restricted ? (
        <p
          role="note"
          className="flex items-start gap-2 rounded-control bg-danger-soft p-3 text-sm font-semibold text-danger"
        >
          <Ban className="mt-0.5 size-4 shrink-0" aria-hidden />
          {g.restrictedWarning}
        </p>
      ) : null}

      <div
        className={cn(
          "flex items-start gap-3 rounded-control border p-3",
          verified ? "border-success/40 bg-success-soft" : "border-warning/40 bg-warning-soft",
        )}
      >
        {verified ? (
          <ShieldCheck className="mt-0.5 size-6 shrink-0 text-success" aria-hidden />
        ) : (
          <ShieldQuestion className="mt-0.5 size-6 shrink-0 text-warning" aria-hidden />
        )}
        <div className="flex flex-col gap-0.5 text-sm">
          <span>
            <StatusBadge kind="verification" value={r.verificationStatus} />
          </span>
          <span className="text-ink">
            {verified && r.verifiedAt
              ? format(g.verifiedOn, { date: formatDate(r.verifiedAt), name: r.verifiedByName ?? "" })
              : g.verifyHint}
          </span>
        </div>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {r.guardian.phone ? (
          <>
            <dt className="flex items-center gap-1 text-ink-muted">
              <Phone className="size-4" aria-hidden />
              {g.phone}
            </dt>
            <dd>{phoneDisplay(r.guardian.phone)}</dd>
          </>
        ) : null}
        {r.guardian.email ? (
          <>
            <dt className="text-ink-muted">{g.email}</dt>
            <dd className="break-all">{r.guardian.email}</dd>
          </>
        ) : null}
      </dl>
      <p className="text-sm">
        {r.hasConsentAuthority ? g.consentAuthority : g.noConsentAuthority}
        {r.mayBeContacted ? null : ` · ${vi.students.create.reviewNotContacted}`}
      </p>
      {edit ? <div className="flex flex-wrap gap-2">{edit}</div> : null}
      {onIntake ? (
        <Button variant="secondary" onClick={onIntake}>
          {viConsent.intake.open}
        </Button>
      ) : null}

      {links ?? (
        <div className="flex flex-col gap-1 border-t border-line pt-3 text-sm">
          <span className="flex items-center gap-1 font-semibold">
            <Smartphone className="size-4" aria-hidden />
            {g.accountTitle}
          </span>
          {r.accountLinks.length ? (
            <ul className="flex flex-col gap-1">
              {r.accountLinks.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-2">
                  <span>{l.accountName}</span>
                  <StatusBadge kind="link" value={l.status} />
                </li>
              ))}
            </ul>
          ) : (
            <span className="text-ink-muted">{g.accountNone}</span>
          )}
        </div>
      )}
    </li>
  );
}
