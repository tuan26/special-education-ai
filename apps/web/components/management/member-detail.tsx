"use client";

import { KeyRound, Plus, UserRound, UserX } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useReauth } from "@/components/shell/reauth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { Alert, ErrorState, PageSkeleton } from "@/components/ui/feedback";
import { FormAlert, focusFirstInvalid } from "@/components/ui/form-alert";
import { ApiError } from "@/lib/api/errors";
import { api } from "@/lib/api/instance";
import { BranchList, Member, RecoveryRequestResult, ReplaceResult, type Branch } from "@/lib/api/org-schemas";
import { formatDate, formatDateTime, looksLikeEmail } from "@/lib/format";
import { isReauthCancelled, splitApiError, toApiError } from "@/lib/forms";
import { assignableRoles, can, canManageMember } from "@/lib/org/roles";
import type { ActivationSheetData } from "@/lib/org/sheet";
import { useLoader } from "@/lib/use-loader";
import { format, vi } from "@/messages/vi";
import { ActivationSheet } from "./activation-sheet";
import { draftBranchId, emptyRoleDraft, resolveDraft, RoleFields, type RoleDraft } from "./role-fields";
import { memberStatusLabel } from "./staff";
import { useActor } from "./use-actor";

const t = vi.member;
type Role = Member["roles"][number];
type Panel = "recovery" | "replace" | null;

/** Member detail (US2/US7): roles, deactivate/reactivate, in-person recovery (C2), account replacement. */
export function MemberDetail({ id }: { id: string }) {
  const actor = useActor();
  const member = useLoader(() => api.get(`/members/${encodeURIComponent(id)}`, { schema: Member }));
  const [branches, setBranches] = useState<Branch[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);

  useEffect(() => {
    api
      .get("/branches", { query: { status: "active" }, schema: BranchList })
      .then((r) => setBranches(r.items))
      .catch(() => undefined);
  }, []);

  if (member.state.status === "loading") return <PageSkeleton />;
  if (member.state.status === "error")
    return (
      <div className="flex flex-col gap-4">
        <BackLink />
        <ErrorState body={member.state.message} onRetry={member.retry} />
      </div>
    );

  const m = member.state.data;
  const manageable = canManageMember(actor, m.roles);
  const statusTone = m.status === "active" ? "success" : m.status === "invited" ? "info" : "warning";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <BackLink />
        <h1 className="text-2xl font-bold break-words">{m.displayName}</h1>
        <span className="flex flex-wrap gap-1.5">
          <Badge tone={statusTone}>{memberStatusLabel(m.status)}</Badge>
        </span>
        <dl className="grid gap-2 sm:grid-cols-2">
          {m.email ? (
            <div>
              <dt className="text-sm font-semibold">{t.email}</dt>
              <dd className="break-all">{m.email}</dd>
            </div>
          ) : null}
          {m.username ? (
            <div>
              <dt className="text-sm font-semibold">{t.username}</dt>
              <dd className="break-all">{m.username}</dd>
            </div>
          ) : null}
        </dl>
        {m.activatedAt ? (
          <p className="text-sm text-ink-muted">
            {format(t.activatedAt, { date: formatDate(m.activatedAt) })}
          </p>
        ) : null}
        {m.pendingActivation ? (
          <p className="text-sm text-ink-muted">
            {format(t.pendingUntil, { date: formatDate(m.pendingActivation.expiresAt) })}
          </p>
        ) : null}
      </div>

      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {!manageable ? <Alert tone="info">{t.cannotManage}</Alert> : null}

      <RolesCard
        member={m}
        branches={branches}
        editable={manageable && can(actor, "member.assign_role") && m.status !== "deactivated"}
        onChanged={(message) => {
          setNotice(message);
          void member.reload();
        }}
      />

      {manageable && can(actor, "member.deactivate") ? (
        <StatusCard
          member={m}
          onChanged={(message) => {
            setNotice(message);
            void member.reload();
          }}
        />
      ) : null}

      {manageable && (can(actor, "recovery.org_assist") || can(actor, "member.replace_account")) ? (
        <section
          aria-labelledby="help"
          className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-card"
        >
          <h2 id="help" className="text-lg font-semibold">
            {t.helpTitle}
          </h2>
          {panel === "recovery" ? (
            <RecoveryAssist
              member={m}
              onClose={() => setPanel(null)}
              onUseReplace={can(actor, "member.replace_account") ? () => setPanel("replace") : undefined}
            />
          ) : panel === "replace" ? (
            <ReplaceAccount
              member={m}
              orgName={actor.orgName}
              onClose={() => {
                setPanel(null);
                void member.reload();
              }}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {can(actor, "recovery.org_assist") && m.status === "active" ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-ink-muted">{t.recoveryHint}</p>
                  <Button variant="secondary" onClick={() => setPanel("recovery")}>
                    <KeyRound className="size-5" aria-hidden />
                    {t.recoveryOpen}
                  </Button>
                </div>
              ) : null}
              {can(actor, "member.replace_account") && m.status !== "deactivated" ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-ink-muted">{t.replaceHint}</p>
                  <Button variant="secondary" onClick={() => setPanel("replace")}>
                    <UserX className="size-5" aria-hidden />
                    {t.replaceOpen}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/nhan-su" className="text-sm font-semibold text-brand underline-offset-4 hover:underline">
      {t.back}
    </Link>
  );
}

const roleText = (r: Role) =>
  `${vi.roles[r.role]} · ${r.branchId ? (r.branchName ?? "") : vi.common.orgWide}`;

function RolesCard({
  member,
  branches,
  editable,
  onChanged,
}: {
  member: Member;
  branches: Branch[];
  editable: boolean;
  onChanged: (message: string) => void;
}) {
  const actor = useActor();
  const withReauth = useReauth();
  const options = assignableRoles(actor, "assign");
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<RoleDraft>(emptyRoleDraft(options));
  const [draftError, setDraftError] = useState<string | undefined>();
  const [addError, setAddError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Role | null>(null);
  const [reason, setReason] = useState("");
  const [removeError, setRemoveError] = useState<string | null>(null);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const d = resolveDraft(actor, branches, draft);
    setDraft(d);
    const branchId = draftBranchId(d);
    if (branchId === undefined) {
      setDraftError(t.branchRequired);
      return;
    }
    setDraftError(undefined);
    setAddError(null);
    setBusy(true);
    try {
      await withReauth(() =>
        api.post(`/members/${encodeURIComponent(member.id)}/roles`, { body: { role: d.role, branchId } }),
      );
      setAdding(false);
      setDraft(emptyRoleDraft(options));
      onChanged(t.roleAdded);
    } catch (e) {
      if (!isReauthCancelled(e)) {
        const apiError = toApiError(e);
        setAddError(apiError.fieldErrors[0]?.message ?? apiError.message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!removing) return;
    setBusy(true);
    setRemoveError(null);
    try {
      await withReauth(() =>
        api.delete(
          `/members/${encodeURIComponent(member.id)}/roles/${encodeURIComponent(removing.assignmentId)}`,
          { body: reason.trim() ? { reason: reason.trim() } : {} },
        ),
      );
      setRemoving(null);
      onChanged(t.roleRemoved);
    } catch (e) {
      if (!isReauthCancelled(e)) setRemoveError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="roles-title"
      className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-card"
    >
      <h2 id="roles-title" className="text-lg font-semibold">
        {t.rolesTitle}
      </h2>
      {member.roles.length === 0 ? <p className="text-ink-muted">{vi.staff.noRoles}</p> : null}
      <ul className="flex flex-col gap-2">
        {member.roles.map((r) => (
          <li
            key={r.assignmentId}
            className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line px-4 py-2"
          >
            <span className="font-medium break-words">{roleText(r)}</span>
            {editable ? (
              <Button
                variant="ghost"
                onClick={() => {
                  setReason("");
                  setRemoveError(null);
                  setRemoving(r);
                }}
                aria-label={format(t.removeRoleLabel, { role: roleText(r) })}
              >
                {t.removeRole}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {editable && options.length ? (
        adding ? (
          <form
            onSubmit={add}
            noValidate
            className="flex flex-col gap-3 rounded-control border border-line p-3"
          >
            <FormAlert message={addError} />
            <RoleFields
              actor={actor}
              roles={options}
              branches={branches}
              value={draft}
              onChange={setDraft}
              error={draftError}
            />
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button type="button" variant="secondary" onClick={() => setAdding(false)} disabled={busy}>
                {vi.common.cancel}
              </Button>
              <Button type="submit" loading={busy} loadingText={vi.common.saving}>
                {t.addRole}
              </Button>
            </div>
          </form>
        ) : (
          <Button variant="secondary" className="sm:self-start" onClick={() => setAdding(true)}>
            <Plus className="size-5" aria-hidden />
            {t.addRole}
          </Button>
        )
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => (o ? undefined : setRemoving(null))}
        title={format(t.removeRoleTitle, { role: removing ? roleText(removing) : "" })}
        description={t.removeRoleBody}
        confirmLabel={t.removeRole}
        variant="danger"
        busy={busy}
        error={removeError}
        onConfirm={() => void remove()}
      >
        <TextAreaField
          label={vi.common.reasonOptional}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
        />
      </ConfirmDialog>
    </section>
  );
}

function StatusCard({ member, onChanged }: { member: Member; onChanged: (message: string) => void }) {
  const withReauth = useReauth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const deactivate = member.status !== "deactivated";

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await withReauth(() =>
        api.post(`/members/${encodeURIComponent(member.id)}/${deactivate ? "deactivate" : "reactivate"}`, {
          body: reason.trim() ? { reason: reason.trim() } : {},
        }),
      );
      setOpen(false);
      onChanged(deactivate ? t.deactivated : t.reactivated);
    } catch (e) {
      if (!isReauthCancelled(e)) setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="account-title"
      className="flex flex-col gap-3 rounded-card bg-surface p-5 shadow-card"
    >
      <h2 id="account-title" className="text-lg font-semibold">
        {t.accountTitle}
      </h2>
      <p className="text-sm text-ink-muted">{deactivate ? t.deactivateBody : t.reactivateBody}</p>
      <Button
        variant={deactivate ? "danger" : "primary"}
        className="sm:self-start"
        onClick={() => {
          setReason("");
          setError(null);
          setOpen(true);
        }}
      >
        {deactivate ? t.deactivate : t.reactivate}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={format(deactivate ? t.deactivateTitle : t.reactivateTitle, { name: member.displayName })}
        description={deactivate ? t.deactivateBody : t.reactivateBody}
        confirmLabel={deactivate ? t.deactivate : t.reactivate}
        variant={deactivate ? "danger" : "primary"}
        busy={busy}
        error={error}
        onConfirm={() => void confirm()}
      >
        {deactivate ? (
          <TextAreaField
            label={vi.common.reasonOptional}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
          />
        ) : null}
      </ConfirmDialog>
    </section>
  );
}

const ra = vi.recoveryAssist;
const DOC_TYPES = [
  { value: "cccd", label: ra.docCccd },
  { value: "passport", label: ra.docPassport },
  { value: "driving_licence", label: ra.docLicense },
  { value: "other_photo_id", label: ra.docOther },
];

function RecoveryAssist({
  member,
  onClose,
  onUseReplace,
}: {
  member: Member;
  onClose: () => void;
  onUseReplace?: (() => void) | undefined;
}) {
  const withReauth = useReauth();
  const formRef = useRef<HTMLFormElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const [inPerson, setInPerson] = useState(false);
  const [scope, setScope] = useState<"password" | "mfa" | "both">("password");
  const [docType, setDocType] = useState(DOC_TYPES[0]!.value);
  const [note, setNote] = useState("");
  const [inPersonError, setInPersonError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [notEligible, setNotEligible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ resetCode: string; expiresAt: string } | null>(null);

  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (!inPerson) {
      setInPersonError(ra.inPersonRequired);
      return focusFirstInvalid(formRef);
    }
    setInPersonError(undefined);
    setBusy(true);
    try {
      const out = await withReauth(() =>
        api.post("/recovery-requests", {
          body: {
            memberId: member.id,
            scope,
            method: "in_person",
            idDocumentType: docType,
            ...(note.trim() ? { note: note.trim() } : {}),
          },
          schema: RecoveryRequestResult,
        }),
      );
      setResult(out);
    } catch (e) {
      if (isReauthCancelled(e)) return;
      const apiError = toApiError(e);
      if (apiError instanceof ApiError && apiError.code === "recovery_not_eligible") setNotEligible(true);
      else setFormError(apiError.message);
    } finally {
      setBusy(false);
    }
  }

  if (notEligible) {
    return (
      <div className="flex flex-col gap-3">
        <Alert tone="warning" title={ra.notEligibleTitle}>
          {ra.notEligibleBody}
        </Alert>
        <div className="flex flex-col gap-3 sm:flex-row">
          {onUseReplace ? <Button onClick={onUseReplace}>{t.replaceOpen}</Button> : null}
          <Button variant="secondary" onClick={onClose}>
            {vi.common.close}
          </Button>
        </div>
      </div>
    );
  }

  if (result) {
    return (
      <div ref={resultRef} tabIndex={-1} className="flex flex-col gap-3 outline-none">
        <h3 className="font-semibold">{format(ra.resultTitle, { name: member.displayName })}</h3>
        <p className="text-sm">{format(ra.resultBody, { time: formatDateTime(result.expiresAt) })}</p>
        <p className="text-sm font-semibold">{ra.codeLabel}</p>
        <p className="font-mono text-2xl font-bold tracking-wider" data-testid="reset-code">
          {result.resetCode}
        </p>
        <p className="text-sm text-ink-muted">{format(ra.resultSteps, { path: "/khoi-phuc" })}</p>
        <Button onClick={onClose} className="sm:self-start">
          {ra.done}
        </Button>
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <h3 className="font-semibold">{ra.title}</h3>
      <Alert tone="warning">{ra.intro}</Alert>
      <FormAlert message={formError} />
      <CheckboxField
        label={ra.inPerson}
        checked={inPerson}
        onChange={(e) => setInPerson(e.target.checked)}
        error={inPersonError}
      />
      <SelectField
        label={ra.scope}
        value={scope}
        onChange={(e) => setScope(e.target.value as typeof scope)}
        options={[
          { value: "password", label: ra.scopePassword },
          { value: "mfa", label: ra.scopeMfa },
          { value: "both", label: ra.scopeBoth },
        ]}
      />
      <SelectField
        label={ra.docType}
        hint={ra.docTypeHint}
        value={docType}
        onChange={(e) => setDocType(e.target.value)}
        options={DOC_TYPES}
      />
      <TextAreaField
        label={ra.note}
        hint={ra.noteHint}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={500}
        rows={2}
      />
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
          {vi.common.cancel}
        </Button>
        <Button type="submit" loading={busy} loadingText={ra.submitting}>
          {ra.submit}
        </Button>
      </div>
    </form>
  );
}

const rp = vi.replaceAccount;

function ReplaceAccount({
  member,
  orgName,
  onClose,
}: {
  member: Member;
  orgName: string;
  onClose: () => void;
}) {
  const withReauth = useReauth();
  const formRef = useRef<HTMLFormElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const [reason, setReason] = useState("");
  const [kind, setKind] = useState<"email" | "username">(member.email ? "email" : "username");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState(member.displayName);
  const [username, setUsername] = useState("");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{
    message: string;
    newId: string | null;
    sheet: ActivationSheetData | null;
  } | null>(null);

  useEffect(() => {
    if (done && !done.sheet) doneRef.current?.focus();
  }, [done]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Record<string, string | undefined> = {};
    if (reason.trim().length < 3) next.reason = rp.reasonRequired;
    if (kind === "email") {
      if (!looksLikeEmail(email)) next.email = vi.validation.email;
    } else if (!displayName.trim())
      next.displayName = format(vi.validation.required, { field: rp.displayName.toLowerCase() });
    setErrors(next);
    setFormError(null);
    if (Object.values(next).some(Boolean)) return focusFirstInvalid(formRef);
    setBusy(true);
    try {
      const newAccount =
        kind === "email"
          ? { email: email.trim() }
          : { displayName: displayName.trim(), ...(username.trim() ? { username: username.trim() } : {}) };
      const out = await withReauth(() =>
        api.post(`/members/${encodeURIComponent(member.id)}/replace`, {
          body: { reason: reason.trim(), newAccount },
          schema: ReplaceResult,
        }),
      );
      setDone({
        message: kind === "email" ? format(rp.emailDone, { email: email.trim() }) : rp.usernameDone,
        newId: out.newMembershipId,
        sheet:
          out.username && out.activationCode
            ? {
                orgName,
                displayName: displayName.trim(),
                username: out.username,
                activationCode: out.activationCode,
                recoveryCodes: out.recoveryCodes,
                expiresAt: out.expiresAt ?? "",
              }
            : null,
      });
    } catch (e) {
      if (isReauthCancelled(e)) return;
      const { fields, form } = splitApiError(toApiError(e), ["reason", "email", "displayName", "username"]);
      setErrors(fields);
      setFormError(form);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    const newLink = done.newId ? (
      <Button asChild className="sm:self-start">
        <Link href={`/nhan-su/${done.newId}`}>{rp.openNew}</Link>
      </Button>
    ) : null;
    return (
      <div className="flex flex-col gap-4">
        <div ref={doneRef} tabIndex={-1} className="outline-none">
          <Alert tone="success">{done.message}</Alert>
        </div>
        {done.sheet ? (
          <ActivationSheet data={done.sheet} onDone={() => setDone({ ...done, sheet: null })} />
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row">
            {newLink}
            <Button variant="secondary" onClick={onClose}>
              {vi.common.close}
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <h3 className="font-semibold">{rp.title}</h3>
      <Alert tone="warning">{rp.intro}</Alert>
      <FormAlert message={formError} />
      <TextAreaField
        label={rp.reason}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        error={errors.reason}
        maxLength={500}
        rows={2}
      />
      <SelectField
        label={rp.kind}
        value={kind}
        onChange={(e) => setKind(e.target.value as typeof kind)}
        options={[
          { value: "email", label: rp.kindEmail },
          { value: "username", label: rp.kindUsername },
        ]}
      />
      {kind === "email" ? (
        <TextField
          label={rp.email}
          type="email"
          inputMode="email"
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />
      ) : (
        <>
          <TextField
            label={rp.displayName}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            error={errors.displayName}
            maxLength={120}
          />
          <TextField
            label={rp.username}
            hint={rp.usernameHint}
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            error={errors.username}
            maxLength={32}
          />
        </>
      )}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
          {vi.common.cancel}
        </Button>
        <Button type="submit" variant="danger" loading={busy} loadingText={rp.submitting}>
          <UserRound className="size-5" aria-hidden />
          {rp.submit}
        </Button>
      </div>
    </form>
  );
}
