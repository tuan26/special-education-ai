"use client";

import { StudentErrorState } from "../student-error";
import type { StudentDocType } from "@sea/contracts";
import { Download, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert, EmptyState, PageSkeleton } from "@/components/ui/feedback";
import { SelectField, TextField } from "@/components/ui/field";
import { formatDate } from "@/lib/format";
import { toApiError } from "@/lib/forms";
import { useLoader } from "@/lib/use-loader";
import { vi } from "@/messages/vi";
import { type DocumentRow, recordsApi } from "./api";

const t = vi.students.records.documents;
const SCAN_TONE = { pending: "info", clean: "success", failed: "warning", infected: "danger" } as const;
const TYPES = Object.keys(t.types) as StudentDocType[];

/**
 * Tab "Tài liệu" (T098, FR-050 → FR-054): upload by type (camera on phones), plain-language scan states (never a
 * technical code), download only when the file is safe, soft delete with a reason for managers.
 */
export function DocumentsTab({
  studentId,
  canUpload,
  canDelete,
}: {
  studentId: string;
  canUpload: boolean;
  canDelete: boolean;
}) {
  const { state, retry, reload } = useLoader(() => recordsApi.listDocuments(studentId));
  const [docType, setDocType] = useState<StudentDocType>("administrative");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "danger" | "success"; text: string } | null>(null);
  const [removing, setRemoving] = useState<DocumentRow | null>(null);
  const [reason, setReason] = useState("");

  if (state.status === "loading") return <PageSkeleton />;
  if (state.status === "error") return <StudentErrorState message={state.message} onRetry={retry} />;

  async function upload() {
    setBusy(true);
    setMsg(null);
    try {
      await recordsApi.uploadDocuments(studentId, docType, files);
      setFiles([]);
      setMsg({ tone: "success", text: vi.students.records.saved });
      await reload();
    } catch (e) {
      setMsg({ tone: "danger", text: toApiError(e).message });
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!removing) return;
    setBusy(true);
    try {
      await recordsApi.deleteDocument(removing.id, reason);
      setRemoving(null);
      setReason("");
      await reload();
    } catch (e) {
      setMsg({ tone: "danger", text: toApiError(e).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {canUpload ? (
        <form
          className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-card"
          onSubmit={(e) => {
            e.preventDefault();
            void upload();
          }}
        >
          <h2 className="font-semibold">{t.upload}</h2>
          <SelectField
            label={t.docType}
            value={docType}
            onChange={(e) => setDocType(e.target.value as StudentDocType)}
            options={TYPES.map((k) => ({ value: k, label: t.types[k] }))}
          />
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            {t.file}
            <span className="font-normal text-ink-muted">{t.camera}</span>
            <input
              type="file"
              multiple
              accept="application/pdf,image/jpeg,image/png,image/heic"
              capture="environment"
              className="min-h-12 text-base font-normal"
              onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 10))}
            />
          </label>
          <Button type="submit" className="self-start" loading={busy} disabled={files.length === 0}>
            <Upload aria-hidden className="size-4" /> {t.upload}
          </Button>
        </form>
      ) : null}
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
      {state.data.length === 0 ? (
        <EmptyState title={t.empty} />
      ) : (
        <ul className="flex flex-col gap-2">
          {state.data.map((d) => (
            <li
              key={d.id}
              className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{d.displayName}</p>
                <p className="text-sm text-ink-muted">
                  {t.types[d.docType]} · {d.uploadedByName} · {formatDate(d.uploadedAt)}
                </p>
                {d.inUse ? <p className="text-sm text-ink-muted">{t.inUse}</p> : null}
              </div>
              <Badge tone={SCAN_TONE[d.scanStatus]}>{t.scan[d.scanStatus]}</Badge>
              {d.scanStatus === "clean" ? (
                <Button asChild variant="secondary">
                  <a href={recordsApi.downloadUrl(d.id)}>
                    <Download aria-hidden className="size-4" /> {t.download}
                  </a>
                </Button>
              ) : null}
              {canDelete && !d.inUse ? (
                <Button
                  variant="secondary"
                  onClick={() => setRemoving(d)}
                  aria-label={`${t.remove}: ${d.displayName}`}
                >
                  <Trash2 aria-hidden className="size-4" /> {t.remove}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => (o ? undefined : setRemoving(null))}
        title={t.removeTitle}
        description={t.removeBody}
        confirmLabel={t.remove}
        variant="danger"
        busy={busy}
        onConfirm={() => void remove()}
      >
        <TextField
          label={t.removeReason}
          value={reason}
          maxLength={200}
          onChange={(e) => setReason(e.target.value)}
        />
      </ConfirmDialog>
    </div>
  );
}
