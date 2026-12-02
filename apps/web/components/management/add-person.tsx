"use client";

import { Mail, Plus, Trash2, UserRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Alert, EmptyState, PageSkeleton } from "@/components/ui/feedback";
import { FormAlert, focusFirstInvalid } from "@/components/ui/form-alert";
import { api } from "@/lib/api/instance";
import { BranchList, InviteResult, UsernameAccountResult, type Branch } from "@/lib/api/org-schemas";
import { formatDate, looksLikeEmail } from "@/lib/format";
import { splitApiError, toApiError } from "@/lib/forms";
import { assignableRoles, can } from "@/lib/org/roles";
import type { ActivationSheetData } from "@/lib/org/sheet";
import { cn } from "@/lib/cn";
import { format, vi } from "@/messages/vi";
import { ActivationSheet } from "./activation-sheet";
import { draftBranchId, emptyRoleDraft, resolveDraft, RoleFields, type RoleDraft } from "./role-fields";
import { useActor } from "./use-actor";

const t = vi.addPerson;
type Kind = "email" | "username";

/** Add a person (US2, D-11): e-mail invitation, or a username account with a printed activation sheet. */
export function AddPerson() {
  const actor = useActor();
  const canEmail = can(actor, "member.invite");
  const canUsername = can(actor, "member.create_username");
  const [branches, setBranches] = useState<Branch[] | null>(null);
  const [kind, setKind] = useState<Kind>(canEmail ? "email" : "username");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const roleOptions = assignableRoles(actor, kind === "email" ? "invite" : "username");
  const [drafts, setDrafts] = useState<RoleDraft[]>([emptyRoleDraft(roleOptions)]);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [invited, setInvited] = useState<string | null>(null);
  const [sheet, setSheet] = useState<ActivationSheetData | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api
      .get("/branches", { query: { status: "active" }, schema: BranchList })
      .then((r) => setBranches(r.items))
      .catch(() => setBranches([]));
  }, []);
  useEffect(() => {
    if (invited) doneRef.current?.focus();
  }, [invited]);

  if (!canEmail && !canUsername) return <Alert tone="info">{t.noPermission}</Alert>;
  if (branches === null) return <PageSkeleton />;

  function chooseKind(next: Kind) {
    setKind(next);
    const options = assignableRoles(actor, next === "email" ? "invite" : "username");
    setDrafts((ds) => ds.map((d) => (d.role && options.includes(d.role) ? d : emptyRoleDraft(options))));
    setErrors({});
    setFormError(null);
  }

  function reset() {
    setEmail("");
    setDisplayName("");
    setUsername("");
    setDrafts([emptyRoleDraft(roleOptions)]);
    setInvited(null);
    setSheet(null);
    setErrors({});
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const list = branches ?? [];
    const resolved = drafts.map((d) => resolveDraft(actor, list, d));
    setDrafts(resolved);
    const next: Record<string, string | undefined> = {};
    if (kind === "email") {
      if (!email.trim()) next.email = format(vi.validation.required, { field: t.email.toLowerCase() });
      else if (!looksLikeEmail(email)) next.email = vi.validation.email;
    } else if (!displayName.trim())
      next.displayName = format(vi.validation.required, { field: t.displayName.toLowerCase() });
    const seen = new Set<string>();
    resolved.forEach((d, i) => {
      const branchId = draftBranchId(d);
      if (branchId === undefined) next[`roles.${i}`] = vi.member.branchRequired;
      const key = `${d.role}|${branchId}`;
      if (seen.has(key)) next[`roles.${i}`] = t.duplicateRole;
      seen.add(key);
    });
    setErrors(next);
    setFormError(null);
    if (Object.values(next).some(Boolean)) return focusFirstInvalid(formRef);

    const roles = resolved.map((d) => ({ role: d.role, branchId: draftBranchId(d) ?? null }));
    setBusy(true);
    try {
      if (kind === "email") {
        const out = await api.post("/invitations", {
          body: { email: email.trim(), roles },
          schema: InviteResult,
        });
        setInvited(format(t.invited, { email: email.trim(), date: formatDate(out.expiresAt) }));
      } else {
        const out = await api.post("/members/username-accounts", {
          body: {
            displayName: displayName.trim(),
            ...(username.trim() ? { username: username.trim() } : {}),
            roles,
          },
          schema: UsernameAccountResult,
        });
        setSheet({
          orgName: actor.orgName,
          displayName: displayName.trim(),
          username: out.username,
          activationCode: out.activationCode,
          recoveryCodes: out.recoveryCodes,
          expiresAt: out.expiresAt,
        });
      }
    } catch (e) {
      const apiError = toApiError(e);
      const known = ["email", "displayName", "username", ...resolved.map((_, i) => `roles.${i}`)];
      const { fields, form } = splitApiError(apiError, known);
      setErrors(fields);
      setFormError(apiError.status === 409 && kind === "email" ? apiError.message : form);
      if (Object.keys(fields).length) focusFirstInvalid(formRef);
    } finally {
      setBusy(false);
    }
  }

  if (sheet) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <ActivationSheet data={sheet} onDone={reset} />
      </div>
    );
  }

  if (invited) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <div ref={doneRef} tabIndex={-1} className="outline-none">
          <Alert tone="success">{invited}</Alert>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button onClick={reset}>{t.addAnother}</Button>
          <Button asChild variant="secondary">
            <Link href="/nhan-su?tab=cho-kich-hoat">{t.backToList}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const noBranches = roleOptions.length > 0 && branches.length === 0 && actor.activeRole !== "owner";

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/nhan-su" className="text-sm font-semibold text-brand underline-offset-4 hover:underline">
          {t.backToList}
        </Link>
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <p className="text-ink-muted">{t.description}</p>
      </div>

      {noBranches ? (
        <EmptyState icon={UserRound} title={vi.branches.emptyTitle} body={vi.branches.emptyBody} />
      ) : null}

      <form
        ref={formRef}
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-5 rounded-card bg-surface p-5 shadow-card"
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold">{t.kindLabel}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {canEmail ? (
              <KindOption
                checked={kind === "email"}
                onChange={() => chooseKind("email")}
                icon={<Mail className="size-6 text-brand" aria-hidden />}
                label={t.kindEmail}
                hint={t.kindEmailHint}
              />
            ) : null}
            {canUsername ? (
              <KindOption
                checked={kind === "username"}
                onChange={() => chooseKind("username")}
                icon={<UserRound className="size-6 text-brand" aria-hidden />}
                label={t.kindUsername}
                hint={t.kindUsernameHint}
              />
            ) : null}
          </div>
        </fieldset>

        <FormAlert message={formError} />

        {kind === "email" ? (
          <TextField
            label={t.email}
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
              label={t.displayName}
              hint={t.displayNameHint}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              error={errors.displayName}
              maxLength={120}
            />
            <TextField
              label={t.username}
              hint={t.usernameHint}
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              error={errors.username}
              maxLength={32}
            />
          </>
        )}

        <fieldset className="flex flex-col gap-4">
          <legend className="mb-2 text-sm font-semibold">{t.rolesTitle}</legend>
          {drafts.map((d, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-control border border-line p-3">
              <RoleFields
                actor={actor}
                roles={roleOptions}
                branches={branches}
                value={d}
                label={drafts.length > 1 ? format(t.roleN, { n: i + 1 }) : vi.member.role}
                onChange={(v) => setDrafts((ds) => ds.map((x, j) => (j === i ? v : x)))}
                error={errors[`roles.${i}`]}
              />
              {drafts.length > 1 ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="self-start"
                  onClick={() => setDrafts((ds) => ds.filter((_, j) => j !== i))}
                >
                  <Trash2 className="size-5" aria-hidden />
                  {format(t.removeRoleRow, { n: i + 1 })}
                </Button>
              ) : null}
            </div>
          ))}
          {drafts.length < 5 ? (
            <Button
              type="button"
              variant="secondary"
              className="self-start"
              onClick={() => setDrafts((ds) => [...ds, emptyRoleDraft(roleOptions)])}
            >
              <Plus className="size-5" aria-hidden />
              {t.addAnotherRole}
            </Button>
          ) : null}
        </fieldset>

        <Button
          type="submit"
          block
          loading={busy}
          loadingText={t.submitting}
          className="sm:w-auto sm:self-end"
        >
          {kind === "email" ? t.submitEmail : t.submitUsername}
        </Button>
      </form>
    </div>
  );
}

function KindOption({
  checked,
  onChange,
  icon,
  label,
  hint,
}: {
  checked: boolean;
  onChange: () => void;
  icon: ReactNode;
  label: string;
  hint: string;
}) {
  return (
    <label
      className={cn(
        "flex min-h-12 cursor-pointer gap-3 rounded-control border p-4",
        checked ? "border-brand bg-brand-soft" : "border-line-strong bg-surface",
      )}
    >
      <input
        type="radio"
        name="kind"
        checked={checked}
        onChange={onChange}
        className="mt-1 size-5 shrink-0 accent-brand"
      />
      <span className="flex flex-col gap-1">
        <span className="flex items-center gap-2 font-semibold">
          {icon}
          {label}
        </span>
        <span className="text-sm text-ink-muted">{hint}</span>
      </span>
    </label>
  );
}
