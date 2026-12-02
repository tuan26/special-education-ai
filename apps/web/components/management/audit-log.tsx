"use client";

import { ScrollText } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SelectField, TextField } from "@/components/ui/field";
import { Alert, EmptyState, ErrorState, PageSkeleton } from "@/components/ui/feedback";
import { api } from "@/lib/api/instance";
import { AuditPage, BranchList, MemberPage, type AuditEvent } from "@/lib/api/org-schemas";
import { AUDIT_GROUPS, auditActionLabel, auditOutcomeLabel, auditRange } from "@/lib/audit";
import { formatDateTime } from "@/lib/format";
import { toApiError } from "@/lib/forms";
import { can } from "@/lib/org/roles";
import { format, vi } from "@/messages/vi";
import { SettingsHeader } from "./settings";
import { useActor } from "./use-actor";

const t = vi.audit;
interface Filters {
  from: string;
  to: string;
  group: string;
  branchId: string;
  actorId: string;
}
const EMPTY: Filters = { from: "", to: "", group: "", branchId: "", actorId: "" };

/** Audit log (FR-026, US5): read-only, newest first, filters by date, activity type, branch and person. */
export function AuditLog() {
  const actor = useActor();
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const [rangeError, setRangeError] = useState<string | undefined>();
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "error"; message: string }
    | { status: "ready"; items: AuditEvent[]; next: string | null }
  >({ status: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);
  const allowed = can(actor, "audit.read");
  const canBranches = can(actor, "branch.read");
  const canPeople = can(actor, "member.read");

  useEffect(() => {
    if (canBranches)
      api
        .get("/branches", { schema: BranchList })
        .then((r) => setBranches(r.items.map((b) => ({ id: b.id, name: b.name }))))
        .catch(() => undefined);
    if (canPeople)
      api
        .get("/members", { query: { limit: 100 }, schema: MemberPage })
        .then((r) => setPeople(r.items.map((m) => ({ id: m.userId, name: m.displayName }))))
        .catch(() => undefined);
  }, [canBranches, canPeople]);

  const fetchPage = useCallback(
    (cursor?: string) => {
      const range = auditRange(applied.from, applied.to);
      return api.get("/audit-events", {
        query: {
          limit: 50,
          from: range.from,
          to: range.to,
          action: applied.group || undefined,
          branchId: applied.branchId || undefined,
          actorId: applied.actorId || undefined,
          cursor,
        },
        schema: AuditPage,
      });
    },
    [applied],
  );

  const load = useCallback(() => {
    setState({ status: "loading" });
    fetchPage()
      .then((p) => setState({ status: "ready", items: p.items, next: p.nextCursor }))
      .catch((e: unknown) => setState({ status: "error", message: toApiError(e).message }));
  }, [fetchPage]);

  useEffect(() => {
    if (allowed) load();
  }, [allowed, load]);

  async function loadMore() {
    if (state.status !== "ready" || !state.next) return;
    setLoadingMore(true);
    try {
      const p = await fetchPage(state.next);
      setState({ status: "ready", items: [...state.items, ...p.items], next: p.nextCursor });
    } catch (e) {
      setState({ status: "error", message: toApiError(e).message });
    } finally {
      setLoadingMore(false);
    }
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (auditRange(draft.from, draft.to).invalid) {
      setRangeError(t.rangeInvalid);
      return;
    }
    setRangeError(undefined);
    setApplied(draft);
  }

  if (!allowed)
    return (
      <div className="flex flex-col gap-6">
        <SettingsHeader title={t.title} />
        <Alert tone="info">{vi.states.notFoundBody}</Alert>
      </div>
    );

  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader title={t.title} description={t.description} />

      <form
        onSubmit={apply}
        aria-label={t.filtersLabel}
        noValidate
        className="grid gap-3 rounded-card bg-surface p-4 shadow-card sm:grid-cols-2 lg:grid-cols-3"
      >
        <TextField
          label={t.from}
          type="date"
          value={draft.from}
          onChange={(e) => setDraft({ ...draft, from: e.target.value })}
        />
        <TextField
          label={t.to}
          type="date"
          value={draft.to}
          onChange={(e) => setDraft({ ...draft, to: e.target.value })}
          error={rangeError}
        />
        <SelectField
          label={t.group}
          value={draft.group}
          onChange={(e) => setDraft({ ...draft, group: e.target.value })}
          options={[
            { value: "", label: vi.common.all },
            ...AUDIT_GROUPS.map((g) => ({ value: `${g}.`, label: t.groups[g] })),
          ]}
        />
        {branches.length ? (
          <SelectField
            label={t.branch}
            value={draft.branchId}
            onChange={(e) => setDraft({ ...draft, branchId: e.target.value })}
            options={[
              { value: "", label: vi.common.all },
              ...branches.map((b) => ({ value: b.id, label: b.name })),
            ]}
          />
        ) : null}
        {people.length ? (
          <SelectField
            label={t.person}
            value={draft.actorId}
            onChange={(e) => setDraft({ ...draft, actorId: e.target.value })}
            options={[
              { value: "", label: vi.common.all },
              ...people.map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
        ) : null}
        <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-1">
          <Button type="submit">{t.apply}</Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setDraft(EMPTY);
              setApplied(EMPTY);
              setRangeError(undefined);
            }}
          >
            {t.reset}
          </Button>
        </div>
      </form>

      {state.status === "loading" ? <PageSkeleton /> : null}
      {state.status === "error" ? <ErrorState body={state.message} onRetry={load} /> : null}
      {state.status === "ready" && state.items.length === 0 ? (
        <EmptyState icon={ScrollText} title={t.empty} />
      ) : null}
      {state.status === "ready" && state.items.length > 0 ? (
        <>
          <ol aria-label={t.listLabel} className="flex flex-col gap-2">
            {state.items.map((e) => (
              <AuditRow key={e.id} event={e} />
            ))}
          </ol>
          {state.next ? (
            <Button
              variant="secondary"
              className="sm:self-start"
              onClick={() => void loadMore()}
              loading={loadingMore}
              loadingText={vi.common.loading}
            >
              {vi.common.loadMore}
            </Button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

const hasData = (v: unknown) =>
  v !== null && v !== undefined && !(typeof v === "object" && Object.keys(v).length === 0);

function AuditRow({ event: e }: { event: AuditEvent }) {
  const outcome = auditOutcomeLabel(e.outcome);
  return (
    <li className="flex flex-col gap-1.5 rounded-control border border-line bg-surface px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{auditActionLabel(e.action)}</p>
        <Badge tone={outcome.tone}>{outcome.label}</Badge>
      </div>
      <p className="text-sm">
        <span className="font-medium">{e.actorName ?? t.system}</span>
        <span className="text-ink-muted"> · {formatDateTime(e.createdAt)}</span>
      </p>
      {e.branchName ? (
        <p className="text-sm text-ink-muted">{format(t.branchLabel, { name: e.branchName })}</p>
      ) : null}
      {e.reason ? (
        <p className="text-sm break-words text-ink-muted">{format(t.reason, { reason: e.reason })}</p>
      ) : null}
      {e.ipAddress ? <p className="text-sm text-ink-muted">{format(t.ip, { ip: e.ipAddress })}</p> : null}
      {hasData(e.before) || hasData(e.after) ? (
        <details className="text-sm">
          <summary className="flex min-h-12 cursor-pointer items-center font-medium text-brand">
            {t.details}
          </summary>
          <div className="grid gap-2 sm:grid-cols-2">
            {hasData(e.before) ? (
              <div>
                <p className="font-semibold">{t.before}</p>
                <pre className="overflow-x-auto rounded-control bg-canvas p-2 text-xs whitespace-pre-wrap break-all">
                  {JSON.stringify(e.before, null, 2)}
                </pre>
              </div>
            ) : null}
            {hasData(e.after) ? (
              <div>
                <p className="font-semibold">{t.after}</p>
                <pre className="overflow-x-auto rounded-control bg-canvas p-2 text-xs whitespace-pre-wrap break-all">
                  {JSON.stringify(e.after, null, 2)}
                </pre>
              </div>
            ) : null}
          </div>
        </details>
      ) : null}
    </li>
  );
}
