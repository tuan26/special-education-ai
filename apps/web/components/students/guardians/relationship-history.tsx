"use client";

import { useEffect, useRef, useState } from "react";
import { History } from "lucide-react";
import { toApiError } from "@/lib/forms";
import { formatDateTime } from "@/lib/format";
import type { RelationshipHistoryItem } from "@/lib/students/types";
import { useStudentData } from "@/lib/students/use-student-data";
import { format } from "@/messages/vi";
import { viGuardians as t } from "@/messages/vi-guardians";

/** One history line in words: "Hạn chế quan hệ · Quản lý Hoa Sen" (no codes, FR-011a). */
export function historyLine(i: Pick<RelationshipHistoryItem, "change" | "actorName">): string {
  return format(t.historyLine, {
    change: t.change[i.change] ?? t.change.updated!,
    actor: i.actorName ?? t.someone,
  });
}

/**
 * "Lịch sử thay đổi" of one relationship (T197, FR-011a): loaded when opened; shows only the change type, who and
 * when (GET /guardian-relationships/{rid}/history). `refreshKey` reloads it after a change on the card.
 */
export function RelationshipHistory({
  relationshipId,
  refreshKey,
}: {
  relationshipId: string;
  refreshKey: number;
}) {
  const data = useStudentData();
  const [items, setItems] = useState<RelationshipHistoryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<number | null>(null);
  const ref = useRef<HTMLDetailsElement>(null);

  function load() {
    setError(null);
    setLoadedKey(refreshKey);
    data
      .relationshipHistory(relationshipId)
      .then(setItems)
      .catch((e: unknown) => setError(toApiError(e).message));
  }

  // A change on the card while the history is open reloads it.
  useEffect(() => {
    if (ref.current?.open && loadedKey !== null && loadedKey !== refreshKey) load();
  }, [refreshKey]);

  return (
    <details
      ref={ref}
      className="border-t border-line pt-3 text-sm"
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open && loadedKey !== refreshKey) load();
      }}
    >
      <summary className="flex min-h-11 cursor-pointer items-center gap-1 font-semibold">
        <History className="size-4" aria-hidden />
        {t.history}
      </summary>
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : items === null ? (
        <p className="text-ink-muted" role="status">
          {t.historyLoading}
        </p>
      ) : items.length ? (
        <ol className="flex flex-col gap-1">
          {items.map((i) => (
            <li key={i.id} className="flex flex-wrap gap-x-2">
              <span>{historyLine(i)}</span>
              <time className="text-ink-muted" dateTime={i.occurredAt}>
                {formatDateTime(i.occurredAt)}
              </time>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-ink-muted">{t.historyEmpty}</p>
      )}
    </details>
  );
}
