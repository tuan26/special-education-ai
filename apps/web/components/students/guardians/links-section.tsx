"use client";

import { useState } from "react";
import { Ban, Link2, Smartphone } from "lucide-react";
import { useCurrentSession } from "@/components/shell/session-gate";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { CheckboxField, SelectField, TextField } from "@/components/ui/field";
import { toApiError } from "@/lib/forms";
import type { EndRelationshipReason, GuardianRelationship, RestrictReason } from "@/lib/students/types";
import { useStudentData } from "@/lib/students/use-student-data";
import { format } from "@/messages/vi";
import { viAccess } from "@/messages/vi-access";
import { viConsent } from "@/messages/vi-consent";
import { StatusBadge } from "../status-badge";
import { type EvidenceTypeCode, type LinkableParent, linksApi } from "./links-api";

const t = viAccess.links;
const rt = viAccess.relationship;
type Link = GuardianRelationship["accountLinks"][number];

export interface LinkPermissions {
  create: boolean;
  decide: boolean;
  manage: boolean;
}

export function useLinkPermissions(): LinkPermissions {
  const { session } = useCurrentSession();
  const p = new Set(session.permissions);
  return {
    create: p.has("guardian_link.create"),
    decide: p.has("guardian_link.decide"),
    manage: p.has("guardian.manage"),
  };
}

/** Which buttons a link shows (the server re-checks everything, including "no self-verification"). */
export function linkActions(link: Link, perms: LinkPermissions): ("verify" | "reject" | "revoke")[] {
  if (!perms.decide) return [];
  if (link.status === "pending") return ["verify", "reject"];
  if (link.status === "verified") return ["revoke"];
  return [];
}

/** Relationship lifecycle buttons: only for an active relationship; "Hạn chế" stays possible to end later. */
export function relationshipActions(
  r: Pick<GuardianRelationship, "status">,
  perms: LinkPermissions,
  accountLinks = true,
): ("link" | "restrict" | "end")[] {
  const out: ("link" | "restrict" | "end")[] = [];
  if (r.status === "active" && perms.create && accountLinks) out.push("link");
  if (r.status === "active" && perms.manage) out.push("restrict");
  if (r.status !== "ended" && perms.manage) out.push("end");
  return out;
}

const EVIDENCE: EvidenceTypeCode[] = [
  "birth_certificate",
  "guardianship_decision",
  "guardian_id_document",
  "other",
];
const options = (labels: Readonly<Record<string, string>>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

type Dialog =
  | { kind: "link"; candidates: LinkableParent[] | null }
  | { kind: "verify"; link: Link }
  | { kind: "reject"; link: Link }
  | { kind: "revoke"; link: Link }
  | { kind: "restrict" }
  | { kind: "end" };

const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * Account-link part of a guardian card (T119, FR-026 → FR-030, FR-013): create a pending link, verify it in person
 * (evidence types only, never document numbers), reject or revoke with a reason code, restrict or end the relationship.
 * Account links talk to the real API only; restrict / end go through the StudentDataSource port (T197), so with
 * `accountLinks={false}` (synthetic prototype) the section shows link states read-only and keeps restrict / end.
 * The server decides permissions, branch scope and self-verification.
 */
export function AccountLinksSection({
  relationship: r,
  onChanged,
  accountLinks = true,
}: {
  relationship: GuardianRelationship;
  onChanged: (notice: string) => void;
  accountLinks?: boolean;
}) {
  const perms = useLinkPermissions();
  const data = useStudentData();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [membershipId, setMembershipId] = useState("");
  const [evidence, setEvidence] = useState<EvidenceTypeCode[]>([]);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [endsOn, setEndsOn] = useState(todayIso());

  function open(d: Dialog) {
    setDialog(d);
    setError(null);
    setEvidence([]);
    setNote("");
    setReason(
      d.kind === "reject"
        ? "identity_not_confirmed"
        : d.kind === "revoke"
          ? "guardian_request"
          : d.kind === "restrict"
            ? "court_order"
            : d.kind === "end"
              ? "guardianship_changed"
              : "",
    );
    if (d.kind === "link") {
      setMembershipId("");
      linksApi
        .linkableParents(r.id)
        .then((items) => {
          setMembershipId(items[0]?.membershipId ?? "");
          setDialog({ kind: "link", candidates: items });
        })
        .catch((e: unknown) => setError(toApiError(e).message));
    }
  }

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError(null);
    try {
      const notice = await action();
      setDialog(null);
      onChanged(notice);
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  const noteBody = note.trim() ? { note: note.trim() } : {};
  function confirm() {
    if (!dialog) return;
    switch (dialog.kind) {
      case "link":
        if (!membershipId) return;
        return run(async () => {
          await linksApi.createLink(r.id, { membershipId });
          return t.created;
        });
      case "verify":
        if (!evidence.length) return setError(viConsent.intake.evidenceRequired);
        return run(async () => {
          await linksApi.verifyLink(dialog.link.id, { evidenceTypes: evidence, ...noteBody });
          return t.verified;
        });
      case "reject":
        return run(async () => {
          await linksApi.rejectLink(dialog.link.id, {
            reasonCode: reason as keyof typeof t.rejectReason,
            ...noteBody,
          });
          return t.rejected;
        });
      case "revoke":
        return run(async () => {
          await linksApi.revokeLink(dialog.link.id, {
            reasonCode: reason as keyof typeof t.revokeReason,
            ...noteBody,
          });
          return t.revoked;
        });
      case "restrict":
        return run(async () => {
          const res = await data.restrictRelationship(r.id, {
            reasonCode: reason as RestrictReason,
            ...noteBody,
          });
          return format(rt.restricted, { count: String(res.affectedLinks) });
        });
      case "end":
        return run(async () => {
          const res = await data.endRelationship(r.id, {
            endsOn,
            reasonCode: reason as EndRelationshipReason,
          });
          return format(rt.ended, { count: String(res.affectedLinks) });
        });
    }
  }

  const relActions = relationshipActions(r, perms, accountLinks);
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3 text-sm">
      <span className="flex items-center gap-1 font-semibold">
        <Smartphone className="size-4" aria-hidden />
        {t.title}
      </span>
      {r.accountLinks.length ? (
        <ul className="flex flex-col gap-2">
          {r.accountLinks.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2">
              <span>{l.accountName}</span>
              <StatusBadge kind="link" value={l.status} />
              {(accountLinks ? linkActions(l, perms) : []).map((a) => (
                <Button
                  key={a}
                  variant={a === "verify" ? "secondary" : "ghost"}
                  onClick={() => open({ kind: a, link: l })}
                >
                  {t[a]}
                </Button>
              ))}
            </li>
          ))}
        </ul>
      ) : (
        <span className="text-ink-muted">{t.none}</span>
      )}
      {relActions.length ? (
        <div className="flex flex-wrap gap-2">
          {relActions.map((a) =>
            a === "link" ? (
              <Button key={a} variant="secondary" onClick={() => open({ kind: "link", candidates: null })}>
                <Link2 className="size-4" aria-hidden />
                {t.add}
              </Button>
            ) : (
              <Button key={a} variant="ghost" onClick={() => open({ kind: a })}>
                {a === "restrict" ? <Ban className="size-4" aria-hidden /> : null}
                {a === "restrict" ? rt.restrict : rt.end}
              </Button>
            ),
          )}
        </div>
      ) : null}

      {dialog ? (
        <ConfirmDialog
          open
          onOpenChange={(o) => (o ? undefined : setDialog(null))}
          busy={busy}
          error={error}
          onConfirm={() => void confirm()}
          variant={
            dialog.kind === "restrict" || dialog.kind === "end" || dialog.kind === "revoke"
              ? "danger"
              : "primary"
          }
          {...dialogCopy(dialog, r)}
        >
          {dialog.kind === "link" ? (
            dialog.candidates === null ? null : dialog.candidates.length ? (
              <SelectField
                label={t.account}
                value={membershipId}
                onChange={(e) => setMembershipId(e.target.value)}
                options={dialog.candidates.map((c) => ({ value: c.membershipId, label: c.displayName }))}
              />
            ) : (
              <p className="text-ink-muted">{t.noCandidates}</p>
            )
          ) : null}
          {dialog.kind === "verify" ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-semibold">{viConsent.intake.evidence}</legend>
              <p className="text-sm text-ink-muted">{viConsent.intake.evidenceHint}</p>
              {EVIDENCE.map((code) => (
                <CheckboxField
                  key={code}
                  label={viConsent.intake.evidenceType[code]}
                  checked={evidence.includes(code)}
                  onChange={(e) =>
                    setEvidence((cur) => (e.target.checked ? [...cur, code] : cur.filter((c) => c !== code)))
                  }
                />
              ))}
            </fieldset>
          ) : null}
          {dialog.kind === "reject" || dialog.kind === "revoke" ? (
            <SelectField
              label={t.reason}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              options={options(dialog.kind === "reject" ? t.rejectReason : t.revokeReason)}
            />
          ) : null}
          {dialog.kind === "restrict" || dialog.kind === "end" ? (
            <SelectField
              label={rt.reason}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              options={options(dialog.kind === "restrict" ? rt.restrictReason : rt.endReason)}
            />
          ) : null}
          {dialog.kind === "end" ? (
            <TextField
              label={rt.endsOn}
              type="date"
              value={endsOn}
              onChange={(e) => setEndsOn(e.target.value)}
            />
          ) : null}
          {dialog.kind !== "link" && dialog.kind !== "end" ? (
            <TextField
              label={dialog.kind === "restrict" ? rt.note : t.note}
              value={note}
              maxLength={dialog.kind === "restrict" ? 200 : 300}
              onChange={(e) => setNote(e.target.value)}
            />
          ) : null}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

/** Title, consequence and confirm label of each dialog (exported for the copy tests). */
export function dialogCopy(
  d: Dialog,
  r: Pick<GuardianRelationship, "verificationStatus">,
): { title: string; description: string; confirmLabel: string } {
  switch (d.kind) {
    case "link":
      return { title: t.addTitle, description: t.addBody, confirmLabel: t.create };
    case "verify":
      return {
        title: t.verifyTitle,
        description:
          r.verificationStatus === "verified" ? t.verifyBody : `${t.verifyBody} ${t.verifyRelationshipToo}`,
        confirmLabel: t.verify,
      };
    case "reject":
      return { title: t.rejectTitle, description: t.rejectBody, confirmLabel: t.reject };
    case "revoke":
      return { title: t.revokeTitle, description: t.revokeBody, confirmLabel: t.revoke };
    case "restrict":
      return { title: rt.restrictTitle, description: rt.restrictBody, confirmLabel: rt.restrict };
    case "end":
      return { title: rt.endTitle, description: rt.endBody, confirmLabel: rt.end };
  }
}

export type { Dialog as LinkDialog };
