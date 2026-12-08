"use client";

import { Download, FileSpreadsheet } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import { useReauth } from "@/components/shell/reauth";
import { studentExportLabel } from "@/components/students/export-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/field";
import { Alert, EmptyState, ErrorState, PageSkeleton } from "@/components/ui/feedback";
import { FormAlert } from "@/components/ui/form-alert";
import { api } from "@/lib/api/instance";
import { ExportList, type ExportJob } from "@/lib/api/org-schemas";
import { formatDateTime } from "@/lib/format";
import { isReauthCancelled, toApiError } from "@/lib/forms";
import { can } from "@/lib/org/roles";
import { useLoader } from "@/lib/use-loader";
import { format, vi } from "@/messages/vi";
import { SettingsHeader } from "./settings";
import { useActor } from "./use-actor";

const t = vi.exports;
const DownloadLink = z.object({ url: z.string().startsWith("/api/v1/files/blob?") });
const POLL_MS = 3000;

const datasetLabel = (k: ExportJob["exportKey"]) =>
  k === "org_admin" ? t.datasetOrg : k === "audit_events" ? t.datasetAudit : studentExportLabel(k);
const STATUS: Record<
  ExportJob["status"],
  { label: string; tone: "info" | "success" | "warning" | "neutral" }
> = {
  queued: { label: t.statusQueued, tone: "info" },
  running: { label: t.statusRunning, tone: "info" },
  ready: { label: t.statusReady, tone: "success" },
  failed: { label: t.statusFailed, tone: "warning" },
  expired: { label: t.statusExpired, tone: "neutral" },
};

/** Data export (Hiến chương XIII): request a file, watch its status, download while it is kept (24 h). */
export function Exports() {
  const actor = useActor();
  const withReauth = useReauth();
  const keys = [
    ...(can(actor, "export.org_admin") ? (["org_admin"] as const) : []),
    ...(can(actor, "export.audit_events") ? (["audit_events"] as const) : []),
  ];
  const jobs = useLoader(() => api.get("/exports", { schema: ExportList }));
  const [exportKey, setExportKey] = useState<string>(keys[0] ?? "");
  const [fileFormat, setFileFormat] = useState<"csv" | "xlsx">("xlsx");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  /**
   * FR-065a (T193): ask for the signed link first, so a refusal (409 "Quyền đã thay đổi — hãy tạo lại bản xuất") is
   * shown on this page; the plain link stays as a fallback without JavaScript.
   */
  async function download(id: string) {
    setDownloadError(null);
    try {
      const { url } = await api.get(`/exports/${encodeURIComponent(id)}/download`, {
        query: { mode: "link" },
        schema: DownloadLink,
      });
      window.location.assign(url);
    } catch (e) {
      setDownloadError(toApiError(e).message);
      void reload();
    }
  }

  const pending =
    jobs.state.status === "ready" &&
    jobs.state.data.items.some((j) => j.status === "queued" || j.status === "running");
  const { reload } = jobs;
  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(() => void reload(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [pending, reload]);

  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await withReauth(() => api.post("/exports", { body: { exportKey, format: fileFormat } }));
      setNotice(t.requested);
      await reload();
    } catch (e) {
      if (!isReauthCancelled(e)) setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader title={t.title} description={t.description} />
      {keys.length === 0 ? (
        <Alert tone="info">{t.noPermission}</Alert>
      ) : (
        <form
          onSubmit={request}
          noValidate
          className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-card"
        >
          <Alert tone="info">{t.keep}</Alert>
          <FormAlert message={error} />
          {notice ? <Alert tone="success">{notice}</Alert> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              label={t.dataset}
              value={exportKey}
              onChange={(e) => setExportKey(e.target.value)}
              options={keys.map((k) => ({ value: k, label: datasetLabel(k) }))}
            />
            <SelectField
              label={t.format}
              value={fileFormat}
              onChange={(e) => setFileFormat(e.target.value as "csv" | "xlsx")}
              options={[
                { value: "xlsx", label: t.xlsx },
                { value: "csv", label: t.csv },
              ]}
            />
          </div>
          <Button type="submit" loading={busy} loadingText={t.requesting} className="sm:self-start">
            <FileSpreadsheet className="size-5" aria-hidden />
            {t.request}
          </Button>
        </form>
      )}

      <section aria-labelledby="export-list" className="flex flex-col gap-3">
        <h2 id="export-list" className="text-lg font-semibold">
          {t.listTitle}
        </h2>
        {jobs.state.status === "loading" ? <PageSkeleton /> : null}
        {jobs.state.status === "error" ? <ErrorState body={jobs.state.message} onRetry={jobs.retry} /> : null}
        {jobs.state.status === "ready" && jobs.state.data.items.length === 0 ? (
          <EmptyState icon={FileSpreadsheet} title={t.empty} />
        ) : null}
        {jobs.state.status === "ready" && jobs.state.data.items.length > 0 ? (
          <ul className="flex flex-col gap-2" aria-live="polite">
            {downloadError ? (
              <li>
                <Alert tone="warning">{downloadError}</Alert>
              </li>
            ) : null}
            {jobs.state.data.items.map((j) => {
              const name = `${datasetLabel(j.exportKey)} (${j.format.toUpperCase()})`;
              const s = STATUS[j.status];
              return (
                <li
                  key={j.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line bg-surface px-4 py-3"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="font-semibold">{name}</p>
                    <p className="text-sm text-ink-muted">
                      {format(t.requestedAt, { date: formatDateTime(j.createdAt) })}
                    </p>
                    {j.status === "ready" && j.expiresAt ? (
                      <p className="text-sm text-ink-muted">
                        {format(t.expiresAt, { date: formatDateTime(j.expiresAt) })}
                      </p>
                    ) : null}
                    {j.status === "failed" ? (
                      <p className="text-sm text-ink-muted">
                        {j.errorCode === "export_scope_changed" ? t.scopeChangedHint : t.failedHint}
                      </p>
                    ) : null}
                    <span>
                      <Badge tone={s.tone}>{s.label}</Badge>
                    </span>
                  </div>
                  {j.status === "ready" ? (
                    <Button asChild variant="secondary">
                      <a
                        href={`/api/v1/exports/${encodeURIComponent(j.id)}/download`}
                        onClick={(e) => {
                          e.preventDefault();
                          void download(j.id);
                        }}
                        aria-label={format(t.downloadLabel, { name })}
                      >
                        <Download className="size-5" aria-hidden />
                        {t.download}
                      </a>
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
