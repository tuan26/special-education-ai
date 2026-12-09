"use client";

import type { CreateProfileItemRequest } from "@sea/contracts";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { TextAreaField } from "@/components/ui/field";
import { toApiError } from "@/lib/forms";
import { vi } from "@/messages/vi";
import { recordsApi } from "./records/api";

const t = vi.students.records.items;
const QUICK = ["interest", "strength", "motivator", "helpful_support", "milestone"] as const;
type Quick = (typeof QUICK)[number];

/**
 * "Thêm ghi nhận nhanh" (T112, FR-044): one text field + quick-choice buttons, source "Giáo viên quan sát" set by the
 * server — doable in under 30 seconds on a phone. Works for teachers and specialists (specialists choose a source in
 * the full form; here the quick add always records a teacher-style observation with source N3).
 */
export function QuickAddSheet({
  studentId,
  onAdded,
}: {
  studentId: string;
  onAdded: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Quick>("interest");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const body: CreateProfileItemRequest = {
        kind,
        content: content.trim(),
        sourceCode: "N3_TEACHER_OBSERVATION",
        ...(kind === "milestone" ? { occurredOn: new Date().toISOString().slice(0, 10) } : {}),
      };
      await recordsApi.addItem(studentId, body);
      setContent("");
      setOpen(false);
      await onAdded();
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button onClick={() => setOpen(true)} className="self-start">
        <Plus aria-hidden className="size-4" /> {t.quickAdd}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t.quickTitle}
        description={t.quickHint}
        confirmLabel={vi.common.save}
        busy={busy}
        error={error}
        onConfirm={() => (content.trim() ? void save() : setError(vi.apiErrors.validation_failed))}
      >
        <fieldset className="flex flex-wrap gap-2">
          <legend className="mb-2 text-sm font-semibold">{t.kind}</legend>
          {QUICK.map((k) => (
            <Button
              key={k}
              type="button"
              variant={kind === k ? "primary" : "secondary"}
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
            >
              {t.kinds[k]}
            </Button>
          ))}
        </fieldset>
        <TextAreaField
          label={t.content}
          value={content}
          maxLength={kind === "milestone" ? 200 : 500}
          onChange={(e) => setContent(e.target.value)}
        />
      </ConfirmDialog>
    </>
  );
}
