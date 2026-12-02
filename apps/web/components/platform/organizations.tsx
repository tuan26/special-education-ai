"use client";

import { Building2, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { useReauth } from "@/components/shell/reauth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { TextAreaField, TextField } from "@/components/ui/field";
import { Alert, EmptyState, ErrorState, PageSkeleton } from "@/components/ui/feedback";
import { FormAlert, focusFirstInvalid } from "@/components/ui/form-alert";
import { api } from "@/lib/api/instance";
import { formatDate, looksLikeEmail } from "@/lib/format";
import { isReauthCancelled, splitApiError, toApiError } from "@/lib/forms";
import { format, vi } from "@/messages/vi";

const t = vi.platform;

const Organization = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(["active", "suspended"]),
  isSynthetic: z.boolean(),
  createdAt: z.string(),
  version: z.number(),
  branchCount: z.number(),
  memberCount: z.number(),
});
type Organization = z.infer<typeof Organization>;
const OrganizationPage = z.object({ items: z.array(Organization), nextCursor: z.string().nullable() });

type ListState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; items: Organization[]; nextCursor: string | null };

/** Platform admin: organizations list, create (invites the owner), suspend/reactivate (contracts §2). */
export function Organizations() {
  const [list, setList] = useState<ListState>({ status: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [target, setTarget] = useState<Organization | null>(null);

  const load = useCallback(async () => {
    setList({ status: "loading" });
    try {
      const page = await api.get("/platform/organizations", {
        query: { limit: 50 },
        schema: OrganizationPage,
      });
      setList({ status: "ready", items: page.items, nextCursor: page.nextCursor });
    } catch (error) {
      setList({ status: "error", message: toApiError(error).message });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function loadMore() {
    if (list.status !== "ready" || !list.nextCursor) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await api.get("/platform/organizations", {
        query: { limit: 50, cursor: list.nextCursor },
        schema: OrganizationPage,
      });
      setList({ status: "ready", items: [...list.items, ...page.items], nextCursor: page.nextCursor });
    } catch (error) {
      setMoreError(toApiError(error).message);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t.title}</h1>
          <p className="text-ink-muted">{t.description}</p>
        </div>
        {!creating ? (
          <Button
            onClick={() => {
              setCreating(true);
              setNotice(null);
            }}
          >
            <Plus className="size-5" aria-hidden />
            {t.create}
          </Button>
        ) : null}
      </div>

      {notice ? <Alert tone="success">{notice}</Alert> : null}

      {creating ? (
        <CreateOrganizationForm
          onCancel={() => setCreating(false)}
          onCreated={(email) => {
            setCreating(false);
            setNotice(format(t.created, { email }));
            void load();
          }}
        />
      ) : null}

      {list.status === "loading" ? <PageSkeleton /> : null}
      {list.status === "error" ? <ErrorState body={list.message} onRetry={() => void load()} /> : null}
      {list.status === "ready" && list.items.length === 0 && !creating ? (
        <EmptyState
          icon={Building2}
          title={vi.home.platform.emptyTitle}
          body={vi.home.platform.emptyBody}
          action={<Button onClick={() => setCreating(true)}>{vi.home.platform.emptyAction}</Button>}
        />
      ) : null}
      {list.status === "ready" && list.items.length > 0 ? (
        <>
          <OrganizationList items={list.items} onChangeStatus={setTarget} />
          {moreError ? <Alert tone="danger">{moreError}</Alert> : null}
          {list.nextCursor ? (
            <Button
              variant="secondary"
              onClick={loadMore}
              loading={loadingMore}
              loadingText={vi.common.loading}
            >
              {t.loadMore}
            </Button>
          ) : null}
        </>
      ) : null}

      <StatusDialog
        org={target}
        onClose={() => setTarget(null)}
        onChanged={(message) => {
          setTarget(null);
          setNotice(message);
          void load();
        }}
      />
    </div>
  );
}

function StatusBadge({ org }: { org: Organization }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      <Badge tone={org.status === "active" ? "success" : "warning"}>
        {org.status === "active" ? t.statusActive : t.statusSuspended}
      </Badge>
      {org.isSynthetic ? <Badge tone="info">{vi.common.syntheticData}</Badge> : null}
    </span>
  );
}

function StatusButton({ org, onClick }: { org: Organization; onClick: () => void }) {
  const suspend = org.status === "active";
  return (
    <Button
      variant="secondary"
      onClick={onClick}
      aria-label={format(suspend ? t.suspendLabel : t.reactivateLabel, { name: org.name })}
    >
      {suspend ? t.suspend : t.reactivate}
    </Button>
  );
}

function OrganizationList({
  items,
  onChangeStatus,
}: {
  items: Organization[];
  onChangeStatus: (org: Organization) => void;
}) {
  return (
    <>
      {/* Phones and tablets: cards. */}
      <ul aria-label={t.listLabel} className="flex flex-col gap-3 md:hidden">
        {items.map((org) => (
          <li key={org.id} className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-card">
            <div className="flex flex-col gap-1.5">
              <p className="text-lg font-semibold break-words">{org.name}</p>
              <StatusBadge org={org} />
              <p className="text-sm text-ink-muted">
                {format(t.counts, { branches: org.branchCount, members: org.memberCount })}
              </p>
              <p className="text-sm text-ink-muted">
                {format(t.createdOn, { date: formatDate(org.createdAt) })}
              </p>
            </div>
            <StatusButton org={org} onClick={() => onChangeStatus(org)} />
          </li>
        ))}
      </ul>
      {/* Desktop: table. */}
      <div className="hidden overflow-x-auto rounded-card bg-surface shadow-card md:block">
        <table className="w-full text-left">
          <caption className="sr-only">{t.listLabel}</caption>
          <thead className="border-b border-line text-sm text-ink-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">
                {t.colName}
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                {t.colStatus}
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                {t.colBranches}
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                {t.colMembers}
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                {t.colCreated}
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                <span className="sr-only">{t.colActions}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((org) => (
              <tr key={org.id} className="border-b border-line last:border-0">
                <th scope="row" className="px-4 py-3 font-semibold">
                  {org.name}
                </th>
                <td className="px-4 py-3">
                  <StatusBadge org={org} />
                </td>
                <td className="px-4 py-3 text-right">{org.branchCount}</td>
                <td className="px-4 py-3 text-right">{org.memberCount}</td>
                <td className="px-4 py-3">{formatDate(org.createdAt)}</td>
                <td className="px-4 py-3 text-right">
                  <StatusButton org={org} onClick={() => onChangeStatus(org)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function CreateOrganizationForm({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: (ownerEmail: string) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = {
      name: name.trim().length >= 2 ? undefined : t.nameRequired,
      contactEmail: contactEmail.trim() && !looksLikeEmail(contactEmail) ? vi.validation.email : undefined,
      ownerEmail: !ownerEmail.trim()
        ? format(vi.validation.required, { field: t.ownerEmail.toLowerCase() })
        : looksLikeEmail(ownerEmail)
          ? undefined
          : vi.validation.email,
    };
    setErrors(next);
    setFormError(null);
    if (Object.values(next).some(Boolean)) return focusFirstInvalid(formRef);
    setBusy(true);
    try {
      const owner = ownerEmail.trim();
      await api.post("/platform/organizations", {
        body: {
          name: name.trim(),
          ownerEmail: owner,
          ...(contactEmail.trim() ? { contactEmail: contactEmail.trim() } : {}),
        },
      });
      onCreated(owner);
    } catch (error) {
      const { fields, form } = splitApiError(toApiError(error), ["name", "contactEmail", "ownerEmail"]);
      setErrors(fields);
      setFormError(form);
      if (Object.keys(fields).length) focusFirstInvalid(formRef);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="create-org" className="rounded-card bg-surface p-5 shadow-card">
      <h2 id="create-org" className="mb-4 text-lg font-semibold">
        {t.createTitle}
      </h2>
      <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormAlert message={formError} />
        <TextField
          label={t.name}
          hint={t.nameHint}
          name="name"
          autoComplete="organization"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
          maxLength={200}
          required
        />
        <TextField
          label={t.contactEmail}
          name="contactEmail"
          type="email"
          inputMode="email"
          autoComplete="off"
          value={contactEmail}
          onChange={(e) => setContactEmail(e.target.value)}
          error={errors.contactEmail}
        />
        <TextField
          label={t.ownerEmail}
          hint={t.ownerEmailHint}
          name="ownerEmail"
          type="email"
          inputMode="email"
          autoComplete="off"
          value={ownerEmail}
          onChange={(e) => setOwnerEmail(e.target.value)}
          error={errors.ownerEmail}
          required
        />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
            {vi.common.cancel}
          </Button>
          <Button type="submit" loading={busy} loadingText={t.submitting}>
            {t.submit}
          </Button>
        </div>
      </form>
    </section>
  );
}

function StatusDialog({
  org,
  onClose,
  onChanged,
}: {
  org: Organization | null;
  onClose: () => void;
  onChanged: (message: string) => void;
}) {
  const withReauth = useReauth();
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<Organization | null>(org);

  // Keep the last organization while the dialog animates closed; reset the form for a new one.
  if (org && org !== shown) {
    setShown(org);
    setReason("");
    setReasonError(undefined);
    setError(null);
  }
  if (!shown) return null;
  const suspend = shown.status === "active";

  async function confirm() {
    if (!shown) return;
    if (reason.trim().length < 3) {
      setReasonError(t.reasonRequired);
      return;
    }
    setReasonError(undefined);
    setError(null);
    setBusy(true);
    try {
      await withReauth(() =>
        api.patch(`/platform/organizations/${encodeURIComponent(shown.id)}/status`, {
          body: { status: suspend ? "suspended" : "active", reason: reason.trim(), version: shown.version },
        }),
      );
      onChanged(format(suspend ? t.suspended : t.reactivated, { name: shown.name }));
    } catch (e) {
      if (isReauthCancelled(e)) return;
      const apiError = toApiError(e);
      setError(apiError.fieldErrors.find((f) => f.path === "reason")?.message ?? apiError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open={org !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={format(suspend ? t.suspendTitle : t.reactivateTitle, { name: shown.name })}
      description={suspend ? t.suspendBody : t.reactivateBody}
      confirmLabel={suspend ? t.suspend : t.reactivate}
      variant={suspend ? "danger" : "primary"}
      busy={busy}
      error={error}
      onConfirm={confirm}
    >
      <TextAreaField
        label={t.reason}
        hint={t.reasonHint}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        error={reasonError}
        maxLength={500}
      />
    </ConfirmDialog>
  );
}
