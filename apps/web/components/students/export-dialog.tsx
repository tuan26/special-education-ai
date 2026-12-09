"use client";

import { useState } from "react";
import { ExportCreated, FullExportCreated } from "@sea/contracts";
import { Download, PackageOpen } from "lucide-react";
import { useCurrentSession } from "@/components/shell/session-gate";
import { useReauth } from "@/components/shell/reauth";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/feedback";
import { SelectField } from "@/components/ui/field";
import { api } from "@/lib/api/instance";
import { isReauthCancelled, toApiError } from "@/lib/forms";
import { viAccess } from "@/messages/vi-access";

const t = viAccess.exports;
type ListKey = keyof typeof t.key;
const LIST_KEYS = Object.keys(t.key) as ListKey[];
type FullReason = keyof typeof t.fullReasonCode;

/** Name of a 002 export in the "Xuất dữ liệu" list (unknown keys keep their code, never hidden). */
export function studentExportLabel(key: string): string {
  if (key === "students.full_bundle") return t.full;
  return (t.key as Record<string, string>)[key] ?? key;
}

/** Keys a session may request: lists need `export.students_list`, pseudonymized `export.students_pseudonymized`. */
export function allowedListKeys(permissions: readonly string[]): ListKey[] {
  return LIST_KEYS.filter((k) =>
    permissions.includes(
      k === "students.pseudonymized" ? "export.students_pseudonymized" : "export.students_list",
    ),
  );
}

/**
 * "Xuất danh sách" (T156, FR-065 → FR-068): pick a list export (or the pseudonymized one) and a format, then POST
 * /exports behind re-authentication (+ MFA). The file appears in "Cài đặt › Xuất dữ liệu", kept 24 h, downloadable only
 * by the requester. The copy says plainly that downloaded data cannot be recalled.
 */
export function StudentListExportButton() {
  const { session } = useCurrentSession();
  const withReauth = useReauth();
  const keys = allowedListKeys(session.permissions);
  const [open, setOpen] = useState(false);
  const [exportKey, setExportKey] = useState<ListKey>(keys[0] ?? "students.list");
  const [fileFormat, setFileFormat] = useState<"csv" | "xlsx">("xlsx");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  if (!keys.length) return null;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await withReauth(() =>
        api.post("/exports", { body: { exportKey, format: fileFormat }, schema: ExportCreated }),
      );
      setOpen(false);
      setNotice(t.requested);
    } catch (e) {
      if (!isReauthCancelled(e)) setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setOpen(true);
          setError(null);
          setNotice(null);
        }}
      >
        <Download className="size-5" aria-hidden />
        {t.open}
      </Button>
      {notice ? (
        <Alert tone="success" className="basis-full">
          {notice}
        </Alert>
      ) : null}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t.title}
        description={t.body}
        confirmLabel={t.request}
        busy={busy}
        error={error}
        onConfirm={() => void submit()}
      >
        <SelectField
          label={t.dataset}
          value={exportKey}
          onChange={(e) => setExportKey(e.target.value as ListKey)}
          options={keys.map((k) => ({ value: k, label: t.key[k] }))}
        />
        {exportKey === "students.pseudonymized" ? <Alert tone="warning">{t.pseudonymizedNote}</Alert> : null}
        <SelectField
          label={t.format}
          value={fileFormat}
          onChange={(e) => setFileFormat(e.target.value as "csv" | "xlsx")}
          options={[
            { value: "xlsx", label: t.xlsx },
            { value: "csv", label: t.csv },
          ]}
        />
        <p className="text-sm text-ink-muted">{t.noRecall}</p>
      </ConfirmDialog>
    </>
  );
}

/**
 * "Xuất trọn bộ hồ sơ" of one child (T156, FR-066): reason code, re-authentication (+ MFA), then POST
 * /students/{id}/full-export. S3 content is included only when a "xem có lý do" session with reason `full_export` is
 * open (the server decides; the result says so). Permission is checked again at download.
 */
export function FullExportButton({ studentId }: { studentId: string }) {
  const { session } = useCurrentSession();
  const withReauth = useReauth();
  const [open, setOpen] = useState(false);
  const [reasonCode, setReasonCode] = useState<FullReason>("guardian_access_request");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; s3: boolean } | null>(null);
  if (!session.permissions.includes("export.student_bundle")) return null;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await withReauth(() =>
        api.post(`/students/${studentId}/full-export`, {
          body: { reasonCode },
          schema: FullExportCreated,
        }),
      );
      setOpen(false);
      setNotice({ text: t.fullRequested, s3: res.includesS3 });
    } catch (e) {
      if (!isReauthCancelled(e)) setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setOpen(true);
          setError(null);
          setNotice(null);
        }}
      >
        <PackageOpen className="size-5" aria-hidden />
        {t.full}
      </Button>
      {notice ? (
        <Alert tone="success" className="basis-full">
          {notice.text}
          {notice.s3 ? ` ${t.fullRequestedS3}` : ""}
        </Alert>
      ) : null}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t.fullTitle}
        description={t.fullBody}
        confirmLabel={t.request}
        busy={busy}
        error={error}
        onConfirm={() => void submit()}
      >
        <SelectField
          label={t.fullReason}
          value={reasonCode}
          onChange={(e) => setReasonCode(e.target.value as FullReason)}
          options={(Object.keys(t.fullReasonCode) as FullReason[]).map((k) => ({
            value: k,
            label: t.fullReasonCode[k],
          }))}
        />
        <p className="text-sm text-ink-muted">{t.fullS3}</p>
        <p className="text-sm text-ink-muted">{t.noRecall}</p>
      </ConfirmDialog>
    </>
  );
}
