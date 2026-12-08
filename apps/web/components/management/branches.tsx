"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Building2, Plus } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { useReauth } from "@/components/shell/reauth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, contentClass, overlayClass } from "@/components/ui/dialog";
import { TextAreaField, TextField } from "@/components/ui/field";
import { Alert, EmptyState, ErrorState, PageSkeleton } from "@/components/ui/feedback";
import { FormAlert, focusFirstInvalid } from "@/components/ui/form-alert";
import { api } from "@/lib/api/instance";
import { BranchList, type Branch } from "@/lib/api/org-schemas";
import { isReauthCancelled, splitApiError, toApiError } from "@/lib/forms";
import { can } from "@/lib/org/roles";
import { useLoader } from "@/lib/use-loader";
import { format, vi } from "@/messages/vi";
import { useActor } from "./use-actor";

const t = vi.branches;
/** Same rule as the API and the database CHECK (FR-078a). */
const BRANCH_CODE = /^[A-Za-z0-9-]{2,20}$/;

/** Branches (FR-004): list, create, edit, deactivate/reactivate. Actions follow the role's permissions. */
export function Branches() {
  const actor = useActor();
  const list = useLoader(() => api.get("/branches", { schema: BranchList }));
  const [editing, setEditing] = useState<Branch | "new" | null>(null);
  const [statusTarget, setStatusTarget] = useState<Branch | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const canCreate = can(actor, "branch.create");
  const canUpdate = can(actor, "branch.update");
  const canSetStatus = can(actor, "branch.set_status");

  const [query, setQuery] = useState("");
  const all = list.state.status === "ready" ? list.state.data.items : [];
  const items = filterBranches(all, query);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t.title}</h1>
          <p className="text-ink-muted">{t.description}</p>
        </div>
        {canCreate ? (
          <Button
            onClick={() => {
              setNotice(null);
              setEditing("new");
            }}
          >
            <Plus className="size-5" aria-hidden />
            {t.create}
          </Button>
        ) : null}
      </div>
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      {list.state.status === "loading" ? <PageSkeleton /> : null}
      {list.state.status === "error" ? <ErrorState body={list.state.message} onRetry={list.retry} /> : null}
      {all.length > 0 ? (
        <div className="max-w-md">
          <TextField
            label={t.search}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={100}
          />
        </div>
      ) : null}
      {all.length > 0 && items.length === 0 ? <p className="text-ink-muted">{t.searchEmpty}</p> : null}
      {list.state.status === "ready" && all.length === 0 ? (
        <EmptyState
          icon={Building2}
          title={t.emptyTitle}
          body={t.emptyBody}
          action={canCreate ? <Button onClick={() => setEditing("new")}>{t.create}</Button> : undefined}
        />
      ) : null}
      {items.length > 0 ? (
        <BranchTable
          items={items}
          canUpdate={canUpdate}
          canSetStatus={canSetStatus}
          onEdit={(b) => {
            setNotice(null);
            setEditing(b);
          }}
          onStatus={(b) => {
            setNotice(null);
            setStatusTarget(b);
          }}
        />
      ) : null}

      <BranchDialog
        branch={editing}
        onClose={() => setEditing(null)}
        onSaved={(message) => {
          setEditing(null);
          setNotice(message);
          void list.reload();
        }}
      />
      <StatusDialog
        branch={statusTarget}
        onClose={() => setStatusTarget(null)}
        onDone={(message) => {
          setStatusTarget(null);
          setNotice(message);
          void list.reload();
        }}
      />
    </div>
  );
}

/** Search by branch code or name (FR-078a), case- and accent-insensitive. */
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
export function filterBranches(items: Branch[], query: string): Branch[] {
  const q = fold(query.trim());
  if (!q) return items;
  return items.filter((b) => fold(b.code).includes(q) || fold(b.name).includes(q));
}

const managerText = (b: Branch) =>
  b.managers.length
    ? format(t.managers, { names: b.managers.map((m) => m.displayName).join(", ") })
    : t.noManager;

function StatusBadge({ b }: { b: Branch }) {
  return (
    <Badge tone={b.status === "active" ? "success" : "warning"}>
      {b.status === "active" ? t.statusActive : t.statusInactive}
    </Badge>
  );
}

function Actions({
  b,
  canUpdate,
  canSetStatus,
  onEdit,
  onStatus,
}: {
  b: Branch;
  canUpdate: boolean;
  canSetStatus: boolean;
  onEdit: (b: Branch) => void;
  onStatus: (b: Branch) => void;
}) {
  const active = b.status === "active";
  return (
    <div className="flex flex-wrap gap-2 md:justify-end">
      {canUpdate ? (
        <Button
          variant="secondary"
          onClick={() => onEdit(b)}
          aria-label={format(t.editLabel, { name: b.name })}
        >
          {vi.common.edit}
        </Button>
      ) : null}
      {canSetStatus ? (
        <Button
          variant="ghost"
          onClick={() => onStatus(b)}
          aria-label={format(active ? t.deactivateLabel : t.activateLabel, { name: b.name })}
        >
          {active ? t.deactivate : t.activate}
        </Button>
      ) : null}
    </div>
  );
}

function BranchTable(props: {
  items: Branch[];
  canUpdate: boolean;
  canSetStatus: boolean;
  onEdit: (b: Branch) => void;
  onStatus: (b: Branch) => void;
}) {
  const { items } = props;
  const hasActions = props.canUpdate || props.canSetStatus;
  return (
    <>
      <ul aria-label={t.listLabel} className="flex flex-col gap-3 md:hidden">
        {items.map((b) => (
          <li key={b.id} className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-card">
            <div className="flex flex-col gap-1.5">
              <p className="text-lg font-semibold break-words">{b.name}</p>
              <p className="text-sm text-ink-muted">{format(t.codeLabel, { code: b.code })}</p>
              <span>
                <StatusBadge b={b} />
              </span>
              {b.address ? <p className="text-sm text-ink-muted break-words">{b.address}</p> : null}
              {b.phone ? <p className="text-sm text-ink-muted">{b.phone}</p> : null}
              <p className="text-sm">{managerText(b)}</p>
            </div>
            {hasActions ? <Actions b={b} {...props} /> : null}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto rounded-card bg-surface shadow-card md:block">
        <table className="w-full text-left">
          <caption className="sr-only">{t.listLabel}</caption>
          <thead className="border-b border-line text-sm text-ink-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">
                {t.colCode}
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                {t.colName}
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                {t.colAddress}
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                {t.colManagers}
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                {t.colStatus}
              </th>
              {hasActions ? (
                <th scope="col" className="px-4 py-3 font-semibold">
                  <span className="sr-only">{t.colActions}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {items.map((b) => (
              <tr key={b.id} className="border-b border-line align-top last:border-0">
                <td className="px-4 py-3 font-mono text-sm whitespace-nowrap">{b.code}</td>
                <th scope="row" className="px-4 py-3 font-semibold">
                  {b.name}
                  {b.phone ? (
                    <span className="block text-sm font-normal text-ink-muted">{b.phone}</span>
                  ) : null}
                </th>
                <td className="px-4 py-3">{b.address ?? ""}</td>
                <td className="px-4 py-3">
                  {b.managers.length ? b.managers.map((m) => m.displayName).join(", ") : t.noManager}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge b={b} />
                </td>
                {hasActions ? (
                  <td className="px-4 py-3">
                    <Actions b={b} {...props} />
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function BranchDialog({
  branch,
  onClose,
  onSaved,
}: {
  branch: Branch | "new" | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  return (
    <Dialog.Root open={branch !== null} onOpenChange={(o) => (o ? undefined : onClose())}>
      <Dialog.Portal>
        <Dialog.Overlay className={overlayClass} />
        <Dialog.Content className={contentClass}>
          {branch !== null ? <BranchForm branch={branch} onClose={onClose} onSaved={onSaved} /> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function BranchForm({
  branch,
  onClose,
  onSaved,
}: {
  branch: Branch | "new";
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const isNew = branch === "new";
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(isNew ? "" : branch.name);
  const [address, setAddress] = useState(isNew ? "" : (branch.address ?? ""));
  const [phone, setPhone] = useState(isNew ? "" : (branch.phone ?? ""));
  const [code, setCode] = useState(isNew ? "" : branch.code);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const codeValue = code.trim();
    const invalid: Record<string, string> = {};
    if (!name.trim()) invalid.name = t.nameRequired;
    if ((codeValue || !isNew) && !BRANCH_CODE.test(codeValue)) invalid.code = t.codeInvalid;
    if (Object.keys(invalid).length) {
      setErrors(invalid);
      return focusFirstInvalid(formRef);
    }
    setErrors({});
    setBusy(true);
    const body = { name: name.trim(), address: address.trim() || null, phone: phone.trim() || null };
    try {
      if (isNew) await api.post("/branches", { body: codeValue ? { ...body, code: codeValue } : body });
      else
        await api.patch(`/branches/${encodeURIComponent(branch.id)}`, {
          body: { ...body, code: codeValue, version: branch.version },
        });
      onSaved(format(isNew ? t.created : t.updated, { name: body.name }));
    } catch (e) {
      const err = toApiError(e);
      if (err.code === "branch_code_taken") {
        setErrors({ code: t.codeTaken });
        focusFirstInvalid(formRef);
        setBusy(false);
        return;
      }
      const { fields, form } = splitApiError(err, ["name", "code", "address", "phone"]);
      setErrors(fields);
      setFormError(form);
      if (Object.keys(fields).length) focusFirstInvalid(formRef);
      setBusy(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Dialog.Title className="text-lg font-semibold">{isNew ? t.createTitle : t.editTitle}</Dialog.Title>
      <Dialog.Description className="sr-only">{t.description}</Dialog.Description>
      <FormAlert message={formError} />
      <TextField
        label={t.name}
        hint={t.nameHint}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.name}
        maxLength={200}
      />
      <TextField
        label={t.code}
        hint={isNew ? t.codeHint : t.codeHintEdit}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        error={errors.code}
        maxLength={20}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
      />
      <TextAreaField
        label={t.address}
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        error={errors.address}
        maxLength={500}
        rows={2}
      />
      <TextField
        label={t.phone}
        type="tel"
        inputMode="tel"
        autoComplete="off"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        error={errors.phone}
        maxLength={30}
      />
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
          {vi.common.cancel}
        </Button>
        <Button type="submit" loading={busy} loadingText={vi.common.saving}>
          {isNew ? t.create : t.save}
        </Button>
      </div>
    </form>
  );
}

function StatusDialog({
  branch,
  onClose,
  onDone,
}: {
  branch: Branch | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const withReauth = useReauth();
  const [shown, setShown] = useState<Branch | null>(branch);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (branch && branch !== shown) {
    setShown(branch);
    setReason("");
    setError(null);
  }
  if (!shown) return null;
  const deactivate = shown.status === "active";

  async function confirm() {
    if (!shown) return;
    setBusy(true);
    setError(null);
    try {
      await withReauth(() =>
        api.post(`/branches/${encodeURIComponent(shown.id)}/${deactivate ? "deactivate" : "activate"}`, {
          body: reason.trim() ? { reason: reason.trim() } : {},
        }),
      );
      onDone(format(deactivate ? t.deactivated : t.activated, { name: shown.name }));
    } catch (e) {
      if (!isReauthCancelled(e)) setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open={branch !== null}
      onOpenChange={(o) => (o ? undefined : onClose())}
      title={format(deactivate ? t.deactivateTitle : t.activateTitle, { name: shown.name })}
      description={deactivate ? t.deactivateBody : t.activateBody}
      confirmLabel={deactivate ? t.deactivate : t.activate}
      variant={deactivate ? "danger" : "primary"}
      busy={busy}
      error={error}
      onConfirm={() => void confirm()}
    >
      <TextAreaField
        label={vi.common.reasonOptional}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={500}
      />
    </ConfirmDialog>
  );
}
