"use client";

import { ChevronRight, Download, ScrollText } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TextAreaField, TextField } from "@/components/ui/field";
import { Alert, ErrorState, PageSkeleton } from "@/components/ui/feedback";
import { FormAlert, focusFirstInvalid } from "@/components/ui/form-alert";
import { api } from "@/lib/api/instance";
import { ModuleList, Org } from "@/lib/api/org-schemas";
import { cn } from "@/lib/cn";
import { splitApiError, toApiError } from "@/lib/forms";
import { can } from "@/lib/org/roles";
import { useLoader } from "@/lib/use-loader";
import { vi } from "@/messages/vi";
import { useActor } from "./use-actor";

const t = vi.settings;

/** Settings sub-navigation: only the parts the role may use. */
export function SettingsNav() {
  const actor = useActor();
  const pathname = usePathname();
  const links = [
    { href: "/cai-dat", label: t.info, show: true },
    { href: "/cai-dat/nhat-ky", label: t.audit, show: can(actor, "audit.read") },
    {
      href: "/cai-dat/xuat-du-lieu",
      label: t.export,
      show: can(actor, "export.org_admin") || can(actor, "export.audit_events"),
    },
  ].filter((l) => l.show);
  return (
    <nav aria-label={t.navLabel} className="max-w-full overflow-x-auto border-b border-line">
      <ul className="flex">
        {links.map((l) => {
          const active = pathname === l.href;
          return (
            <li key={l.href} className="shrink-0">
              <Link
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-12 items-center border-b-2 border-transparent px-3 font-medium whitespace-nowrap text-ink-muted hover:text-ink",
                  active && "border-brand text-brand",
                )}
              >
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SettingsHeader({ title, description }: { title: string; description?: string }) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-sm font-semibold text-brand">{t.title}</p>
        <h1 className="text-2xl font-bold">{title}</h1>
        {description ? <p className="text-ink-muted">{description}</p> : null}
      </div>
      <SettingsNav />
    </div>
  );
}

/** /cai-dat: organization info (editable by owners), logo, single-owner advice (D-24a), modules (read-only). */
export function Settings() {
  const actor = useActor();
  const org = useLoader(() => api.get("/org", { schema: Org }));
  const modules = useLoader(() => api.get("/org/modules", { schema: ModuleList }));
  const editable = can(actor, "org.update");
  // Kept here: the form remounts with the reloaded version after a conflict.
  const [notice, setNotice] = useState<"saved" | "conflict" | null>(null);

  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader title={t.info} />

      {org.state.status === "loading" ? <PageSkeleton /> : null}
      {org.state.status === "error" ? <ErrorState body={org.state.message} onRetry={org.retry} /> : null}
      {org.state.status === "ready" ? (
        <>
          {org.state.data.singleOwnerWarning && actor.activeRole === "owner" ? <SingleOwnerAdvice /> : null}
          {notice === "conflict" ? <Alert tone="warning">{t.conflict}</Alert> : null}
          {notice === "saved" ? <Alert tone="success">{t.saved}</Alert> : null}
          <OrgInfo
            key={org.state.data.version}
            org={org.state.data}
            editable={editable}
            onSaved={() => {
              setNotice("saved");
              void org.reload();
            }}
            onConflict={() => {
              setNotice("conflict");
              void org.reload();
            }}
          />
          <LogoCard org={org.state.data} editable={editable} onUploaded={() => void org.reload()} />
        </>
      ) : null}

      <section
        aria-labelledby="modules"
        className="flex flex-col gap-3 rounded-card bg-surface p-5 shadow-card"
      >
        <h2 id="modules" className="text-lg font-semibold">
          {t.modules}
        </h2>
        <p className="text-sm text-ink-muted">{t.modulesBody}</p>
        {modules.state.status === "loading" ? <PageSkeleton /> : null}
        {modules.state.status === "error" ? (
          <ErrorState body={modules.state.message} onRetry={modules.retry} />
        ) : null}
        {modules.state.status === "ready" ? (
          <ul className="flex flex-col gap-2">
            {modules.state.data.map((m) => (
              <li
                key={m.moduleKey}
                className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line px-4 py-3"
              >
                <span className="font-medium">
                  {(t.moduleNames as Record<string, string>)[m.moduleKey] ?? m.moduleKey}
                </span>
                <Badge tone={m.enabled ? "success" : "neutral"}>{m.enabled ? t.moduleOn : t.moduleOff}</Badge>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {can(actor, "audit.read") || can(actor, "export.org_admin") || can(actor, "export.audit_events") ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {can(actor, "audit.read") ? (
            <SettingsLink
              href="/cai-dat/nhat-ky"
              icon={<ScrollText className="size-6 text-brand" aria-hidden />}
              title={t.audit}
              body={t.auditLink}
            />
          ) : null}
          {can(actor, "export.org_admin") || can(actor, "export.audit_events") ? (
            <SettingsLink
              href="/cai-dat/xuat-du-lieu"
              icon={<Download className="size-6 text-brand" aria-hidden />}
              title={t.export}
              body={t.exportLink}
            />
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

function SettingsLink({
  href,
  icon,
  title,
  body,
}: {
  href: string;
  icon: ReactNode;
  title: string;
  body: string;
}) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-16 items-center gap-3 rounded-card border border-line bg-surface p-4 shadow-card hover:border-brand"
      >
        {icon}
        <span className="flex flex-1 flex-col">
          <span className="font-semibold">{title}</span>
          <span className="text-sm text-ink-muted">{body}</span>
        </span>
        <ChevronRight className="size-5 text-ink-muted" aria-hidden />
      </Link>
    </li>
  );
}

/** D-24a: advice only, never blocking. */
export function SingleOwnerAdvice() {
  return (
    <Alert tone="warning" title={t.singleOwnerTitle}>
      <p>{t.singleOwnerBody}</p>
      <Link
        href="/nhan-su/them"
        className="mt-2 inline-flex min-h-12 items-center font-semibold text-brand underline"
      >
        {t.singleOwnerAction}
      </Link>
    </Alert>
  );
}

function OrgInfo({
  org,
  editable,
  onSaved,
  onConflict,
}: {
  org: Org;
  editable: boolean;
  onSaved: () => void;
  onConflict: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [displayName, setDisplayName] = useState(org.displayName);
  const [contactPhone, setContactPhone] = useState(org.contactPhone ?? "");
  const [address, setAddress] = useState(org.address ?? "");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (!displayName.trim()) {
      setErrors({ displayName: t.nameRequired });
      return focusFirstInvalid(formRef);
    }
    setErrors({});
    setBusy(true);
    try {
      await api.patch("/org", {
        body: {
          displayName: displayName.trim(),
          contactPhone: contactPhone.trim() || null,
          address: address.trim() || null,
          version: org.version,
        },
      });
      onSaved();
    } catch (e) {
      const apiError = toApiError(e);
      if (apiError.status === 409) onConflict();
      else {
        const { fields, form } = splitApiError(apiError, [
          "displayName",
          "contactPhone",
          "address",
          "timezone",
        ]);
        setErrors(fields);
        setFormError(form);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="org-info"
      className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-card"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="org-info" className="text-lg font-semibold">
          {t.info}
        </h2>
        {org.isSynthetic ? <Badge tone="info">{vi.common.syntheticData}</Badge> : null}
      </div>
      {editable ? (
        <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-4">
          <FormAlert message={formError} />
          <TextField
            label={t.displayName}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            error={errors.displayName}
            maxLength={200}
          />
          <TextField
            label={t.contactPhone}
            type="tel"
            inputMode="tel"
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            error={errors.contactPhone}
            maxLength={30}
          />
          <TextAreaField
            label={t.address}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            error={errors.address}
            maxLength={500}
            rows={2}
          />
          <ReadOnlyRows org={org} only={["contactEmail", "timezone"]} />
          <Button type="submit" loading={busy} loadingText={vi.common.saving} className="sm:self-start">
            {t.save}
          </Button>
        </form>
      ) : (
        <>
          <p className="text-sm text-ink-muted">{t.readOnly}</p>
          <ReadOnlyRows
            org={org}
            only={["displayName", "contactPhone", "address", "contactEmail", "timezone"]}
          />
        </>
      )}
    </section>
  );
}

const ROW_LABEL = {
  displayName: t.displayName,
  contactPhone: t.contactPhone,
  address: t.address,
  contactEmail: t.contactEmail,
  timezone: t.timezone,
} as const;

function ReadOnlyRows({ org, only }: { org: Org; only: (keyof typeof ROW_LABEL)[] }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      {only.map((k) => (
        <div key={k}>
          <dt className="text-sm font-semibold">{ROW_LABEL[k]}</dt>
          <dd className="break-words">{org[k] || t.notSet}</dd>
        </div>
      ))}
    </dl>
  );
}

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];
const LOGO_MAX = 1024 * 1024;

function LogoCard({ org, editable, onUploaded }: { org: Org; editable: boolean; onUploaded: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [currentFailed, setCurrentFailed] = useState(false);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const f = event.target.files?.[0] ?? null;
    setNotice(null);
    setError(undefined);
    setFile(null);
    setPreview(null);
    if (!f) return;
    if (!LOGO_TYPES.includes(f.type)) return setError(t.logoType);
    if (f.size > LOGO_MAX) return setError(t.logoTooBig);
    setFile(f);
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(undefined);
    try {
      const form = new FormData();
      form.append("file", file);
      await api.put("/org/logo", { body: form });
      setNotice(t.logoUploaded);
      setFile(null);
      setPreview(null);
      setCurrentFailed(false);
      onUploaded();
    } catch (e) {
      const apiError = toApiError(e);
      setError(apiError.fieldErrors.find((f) => f.path === "file")?.message ?? apiError.message);
    } finally {
      setBusy(false);
    }
  }

  const hasLogo = Boolean(org.logoFileId) && !currentFailed;
  return (
    <section aria-labelledby="logo" className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-card">
      <h2 id="logo" className="text-lg font-semibold">
        {t.logo}
      </h2>
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      <div className="flex flex-wrap items-center gap-4">
        {hasLogo ? (
          <img
            src={`/api/v1/org/logo?v=${org.logoFileId}`}
            alt={t.logoAlt}
            className="size-24 rounded-control border border-line object-contain"
            onError={() => setCurrentFailed(true)}
          />
        ) : (
          <p className="text-ink-muted">{t.logoNone}</p>
        )}
        {preview ? (
          <img
            src={preview}
            alt={t.logoPreviewAlt}
            className="size-24 rounded-control border border-brand object-contain"
          />
        ) : null}
      </div>
      {editable ? (
        <form onSubmit={upload} noValidate className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="logo-file" className="text-sm font-semibold">
              {t.logoChoose}
            </label>
            <p id="logo-hint" className="text-sm text-ink-muted">
              {t.logoHint}
            </p>
            <input
              id="logo-file"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={choose}
              aria-describedby={error ? "logo-hint logo-error" : "logo-hint"}
              aria-invalid={error ? true : undefined}
              className="min-h-12 max-w-full text-base file:mr-3 file:min-h-12 file:rounded-control file:border file:border-line-strong file:bg-surface file:px-4 file:font-semibold"
            />
            {error ? (
              <p id="logo-error" className="text-sm font-medium text-danger">
                {error}
              </p>
            ) : null}
          </div>
          {file ? (
            <Button type="submit" loading={busy} loadingText={t.logoUploading} className="sm:self-start">
              {t.logoUpload}
            </Button>
          ) : null}
        </form>
      ) : null}
    </section>
  );
}
