"use client";

import { StudentErrorState } from "./student-error";
import { useRef, useState } from "react";
import { AccessLogPage } from "@sea/contracts";
import { History } from "lucide-react";
import type { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, PageSkeleton } from "@/components/ui/feedback";
import { TextField } from "@/components/ui/field";
import { api } from "@/lib/api/instance";
import { formatDateTime } from "@/lib/format";
import { useLoader } from "@/lib/use-loader";
import { format, vi } from "@/messages/vi";
import { viAccess } from "@/messages/vi-access";

const t = viAccess.accessLog;
export type AccessLogEntry = z.infer<typeof AccessLogPage>["items"][number];

export const accessLogApi = {
  page: (studentId: string, query: { from?: string; to?: string; cursor?: string }) =>
    api.get(`/students/${studentId}/access-log`, { query, schema: AccessLogPage }),
};

/** Who did it, in words ("Hệ thống" for jobs, never an internal id). */
export function actorLabel(e: Pick<AccessLogEntry, "actorType" | "actorName">): string {
  if (e.actorType === "system") return t.system;
  if (e.actorType === "platform_admin") return t.platform;
  return e.actorName ?? t.unknownActor;
}

/** Action in plain Vietnamese; unknown codes fall back to the code itself (never hidden). */
export const actionLabel = (action: string): string => t.action[action] ?? action;

const OUTCOME_TONE = { success: "success", denied: "danger", failure: "warning" } as const;

/**
 * "Lịch sử truy cập" (T145, FR-074 → FR-077): owner sees every event, a branch manager only events of their branch at
 * the time (decided by the API). Shown inside the "Lịch sử" tab for roles holding `access_log.read`. Only actor, time,
 * action, section, outcome, reason code and branch: never child content.
 */
export function AccessLogSection({ studentId }: { studentId: string }) {
  const [filter, setFilter] = useState({ from: "", to: "" });
  const applied = useRef(filter);
  const [more, setMore] = useState<AccessLogEntry[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const query = (f: typeof filter, c?: string) => ({
    ...(f.from ? { from: f.from } : {}),
    ...(f.to ? { to: f.to } : {}),
    ...(c ? { cursor: c } : {}),
  });
  const { state, retry, reload } = useLoader(async () => {
    const page = await accessLogApi.page(studentId, query(applied.current));
    setMore([]);
    setCursor(page.nextCursor);
    return page;
  });

  return (
    <section aria-labelledby="access-log-title" className="flex flex-col gap-3 border-t border-line pt-4">
      <h2 id="access-log-title" className="text-lg font-semibold">
        {t.title}
      </h2>
      <p className="text-sm text-ink-muted">{t.intro}</p>
      <form
        className="grid gap-2 sm:grid-cols-3 sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          applied.current = filter;
          void reload();
        }}
      >
        <TextField
          label={t.from}
          type="date"
          value={filter.from}
          onChange={(e) => setFilter({ ...filter, from: e.target.value })}
        />
        <TextField
          label={t.to}
          type="date"
          value={filter.to}
          onChange={(e) => setFilter({ ...filter, to: e.target.value })}
        />
        <Button type="submit" variant="secondary">
          {t.filter}
        </Button>
      </form>
      {state.status === "loading" ? <PageSkeleton /> : null}
      {state.status === "error" ? <StudentErrorState message={state.message} onRetry={retry} /> : null}
      {state.status === "ready" ? <AccessLogList items={[...state.data.items, ...more]} /> : null}
      {state.status === "ready" && cursor ? (
        <Button
          variant="secondary"
          className="self-start"
          onClick={async () => {
            const page = await accessLogApi.page(studentId, query(applied.current, cursor));
            setMore((m) => [...m, ...page.items]);
            setCursor(page.nextCursor);
          }}
        >
          {vi.common.loadMore}
        </Button>
      ) : null}
    </section>
  );
}

/** FR-081a: words instead of internal codes ("student_level:S2" → role may not see this level). */
export const sectionLabel = (code: string) => t.sections[code] ?? code;
export function reasonLabel(code: string): string {
  if (code.startsWith("student_level:")) return t.reasons.level_denied!;
  return t.reasons[code] ?? code;
}

/** Pure list (unit-tested). */
export function AccessLogList({ items }: { items: AccessLogEntry[] }) {
  if (!items.length) return <EmptyState icon={History} title={t.empty} />;
  return (
    <ol className="flex flex-col gap-2">
      {items.map((e) => (
        <li
          key={e.id}
          className="flex flex-col gap-1 rounded-control border border-line bg-surface px-4 py-3 text-sm"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{actionLabel(e.action)}</span>
            <Badge tone={OUTCOME_TONE[e.outcome]}>{t.outcome[e.outcome]}</Badge>
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-ink-muted">
            <span>{formatDateTime(e.occurredAt)}</span>
            <span>{actorLabel(e)}</span>
            {e.branchName ? <span>{format(t.branch, { name: e.branchName })}</span> : null}
            {e.section ? <span>{format(t.section, { name: sectionLabel(e.section) })}</span> : null}
            {e.reason ? <span>{format(t.reason, { code: reasonLabel(e.reason) })}</span> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
