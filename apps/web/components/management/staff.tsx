"use client";

import type { OrgRole } from "@sea/contracts";
import { ChevronRight, Mail, Search, UserPlus, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useReauth } from "@/components/shell/reauth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/field";
import { Alert, EmptyState, ErrorState, PageSkeleton } from "@/components/ui/feedback";
import { Tabs } from "@/components/ui/tabs";
import { api } from "@/lib/api/instance";
import {
  BranchList,
  InvitationList,
  MemberPage,
  ResendResult,
  type Branch,
  type Invitation,
  type Member,
} from "@/lib/api/org-schemas";
import { formatDate } from "@/lib/format";
import { isReauthCancelled, toApiError } from "@/lib/forms";
import { can, ROLE_ORDER } from "@/lib/org/roles";
import type { ActivationSheetData } from "@/lib/org/sheet";
import { format, vi } from "@/messages/vi";
import { ActivationSheet } from "./activation-sheet";
import { useActor } from "./use-actor";

const t = vi.staff;
type Tab = "active" | "invited" | "deactivated";
const TAB_PARAM: Record<Tab, string> = {
  active: "dang-lam-viec",
  invited: "cho-kich-hoat",
  deactivated: "da-vo-hieu-hoa",
};
const tabFromParam = (p: string | null): Tab =>
  (Object.entries(TAB_PARAM).find(([, v]) => v === p)?.[0] as Tab | undefined) ?? "active";

export const memberStatusLabel = (s: Member["status"]) =>
  s === "active" ? t.statusActive : s === "invited" ? t.statusInvited : t.statusDeactivated;

export function roleSummary(
  roles: readonly { role: OrgRole; branchId: string | null; branchName?: string | null }[],
  branchNames?: ReadonlyMap<string, string>,
) {
  if (!roles.length) return t.noRoles;
  return roles
    .map((r) => {
      const branch = r.branchId ? (r.branchName ?? branchNames?.get(r.branchId) ?? "") : vi.common.orgWide;
      return branch ? `${vi.roles[r.role]} · ${branch}` : vi.roles[r.role];
    })
    .join("; ");
}

/** Staff (US2/US4): active, pending activation, deactivated; search and filters; invitations. */
export function Staff() {
  const actor = useActor();
  const router = useRouter();
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>(tabFromParam(params.get("tab")));
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState({ q: "", branchId: "", role: "" });
  const [branches, setBranches] = useState<Branch[]>([]);
  const canAdd = can(actor, "member.invite") || can(actor, "member.create_username");

  const canReadBranches = can(actor, "branch.read");
  useEffect(() => {
    if (!canReadBranches) return;
    api
      .get("/branches", { schema: BranchList })
      .then((r) => setBranches(r.items))
      .catch(() => undefined);
  }, [canReadBranches]);

  function changeTab(next: Tab) {
    setTab(next);
    router.replace(`/nhan-su?tab=${TAB_PARAM[next]}`, { scroll: false });
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setApplied((a) => ({ ...a, q: query.trim() }));
  }

  const filtered = Boolean(applied.q || applied.branchId || applied.role);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t.title}</h1>
          <p className="text-ink-muted">{t.description}</p>
        </div>
        {canAdd ? (
          <Button asChild>
            <Link href="/nhan-su/them">
              <UserPlus className="size-5" aria-hidden />
              {t.add}
            </Link>
          </Button>
        ) : null}
      </div>

      <section aria-label={t.search} className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-card">
        <form onSubmit={search} role="search" className="flex items-end gap-2">
          <TextField
            label={t.search}
            type="search"
            className="min-w-0 flex-1"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={100}
          />
          <Button type="submit" variant="secondary" aria-label={t.searchButton}>
            <Search className="size-5" aria-hidden />
            <span className="sr-only sm:not-sr-only">{t.searchButton}</span>
          </Button>
        </form>
        <div className="grid gap-3 sm:grid-cols-2">
          {branches.length ? (
            <SelectField
              label={t.filterBranch}
              value={applied.branchId}
              onChange={(e) => setApplied((a) => ({ ...a, branchId: e.target.value }))}
              options={[
                { value: "", label: vi.common.all },
                ...branches.map((b) => ({ value: b.id, label: b.name })),
              ]}
            />
          ) : null}
          <SelectField
            label={t.filterRole}
            value={applied.role}
            onChange={(e) => setApplied((a) => ({ ...a, role: e.target.value }))}
            options={[
              { value: "", label: vi.common.all },
              ...ROLE_ORDER.map((r) => ({ value: r, label: vi.roles[r] })),
            ]}
          />
        </div>
      </section>

      <Tabs
        label={t.tabsLabel}
        value={tab}
        onChange={changeTab}
        items={[
          { key: "active", label: t.tabActive },
          { key: "invited", label: t.tabPending },
          { key: "deactivated", label: t.tabDeactivated },
        ]}
      >
        {tab === "invited" ? (
          <PendingTab
            filters={applied}
            branches={branches}
            canInvite={can(actor, "member.invite")}
            orgName={actor.orgName}
          />
        ) : (
          <MemberList
            key={`${tab}-${JSON.stringify(applied)}`}
            status={tab}
            filters={applied}
            filtered={filtered}
          />
        )}
      </Tabs>
    </div>
  );
}

type Filters = { q: string; branchId: string; role: string };

function useMembers(status: Tab, filters: Filters) {
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "error"; message: string }
    | { status: "ready"; items: Member[]; next: string | null }
  >({ status: "loading" });
  const [more, setMore] = useState(false);

  const load = useCallback(
    async (cursor?: string) => {
      const page = await api.get("/members", {
        query: {
          status,
          limit: 50,
          q: filters.q || undefined,
          branchId: filters.branchId || undefined,
          role: filters.role || undefined,
          cursor,
        },
        schema: MemberPage,
      });
      return page;
    },
    [status, filters.q, filters.branchId, filters.role],
  );

  const reload = useCallback(() => {
    setState({ status: "loading" });
    load()
      .then((p) => setState({ status: "ready", items: p.items, next: p.nextCursor }))
      .catch((e: unknown) => setState({ status: "error", message: toApiError(e).message }));
  }, [load]);

  useEffect(() => {
    reload();
  }, [reload]);

  async function loadMore() {
    if (state.status !== "ready" || !state.next) return;
    setMore(true);
    try {
      const p = await load(state.next);
      setState({ status: "ready", items: [...state.items, ...p.items], next: p.nextCursor });
    } catch (e) {
      setState({ status: "error", message: toApiError(e).message });
    } finally {
      setMore(false);
    }
  }
  return { state, reload, loadMore, loadingMore: more };
}

function MemberCards({ items }: { items: Member[] }) {
  return (
    <ul aria-label={t.listLabel} className="grid gap-3 md:grid-cols-2">
      {items.map((m) => (
        <li key={m.id}>
          <Link
            href={`/nhan-su/${m.id}`}
            className="flex min-h-20 items-center gap-3 rounded-card border border-line bg-surface p-4 shadow-card hover:border-brand"
          >
            <UserRound className="size-8 shrink-0 text-brand" aria-hidden />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="font-semibold break-words">{m.displayName}</span>
              <span className="text-sm break-all text-ink-muted">{m.email ?? m.username ?? ""}</span>
              <span className="text-sm">{roleSummary(m.roles)}</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-ink-muted" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function MemberList({ status, filters, filtered }: { status: Tab; filters: Filters; filtered: boolean }) {
  const { state, reload, loadMore, loadingMore } = useMembers(status, filters);
  if (state.status === "loading") return <PageSkeleton />;
  if (state.status === "error") return <ErrorState body={state.message} onRetry={reload} />;
  if (!state.items.length)
    return (
      <EmptyState
        icon={UserRound}
        title={filtered ? t.emptyFiltered : status === "active" ? t.emptyActive : t.emptyDeactivated}
      />
    );
  return (
    <div className="flex flex-col gap-4">
      <MemberCards items={state.items} />
      {state.next ? (
        <Button
          variant="secondary"
          onClick={() => void loadMore()}
          loading={loadingMore}
          className="sm:self-start"
        >
          {vi.common.loadMore}
        </Button>
      ) : null}
    </div>
  );
}

const invitationName = (i: Invitation) => i.displayName ?? i.email ?? i.username ?? "";

function PendingTab({
  filters,
  branches,
  canInvite,
  orgName,
}: {
  filters: Filters;
  branches: Branch[];
  canInvite: boolean;
  orgName: string;
}) {
  const withReauth = useReauth();
  const members = useMembers("invited", filters);
  const [invitations, setInvitations] = useState<
    { status: "loading" } | { status: "error"; message: string } | { status: "ready"; items: Invitation[] }
  >(canInvite ? { status: "loading" } : { status: "ready", items: [] });
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<Invitation | null>(null);
  const [sheet, setSheet] = useState<ActivationSheetData | null>(null);
  const branchNames = new Map(branches.map((b) => [b.id, b.name]));

  const loadInvitations = useCallback(() => {
    if (!canInvite) return;
    setInvitations({ status: "loading" });
    api
      .get("/invitations", { schema: InvitationList })
      .then((r) => setInvitations({ status: "ready", items: r.items }))
      .catch((e: unknown) => setInvitations({ status: "error", message: toApiError(e).message }));
  }, [canInvite]);

  useEffect(() => {
    loadInvitations();
  }, [loadInvitations]);

  async function resend(inv: Invitation) {
    setBusy(inv.id);
    setNotice(null);
    setError(null);
    try {
      const out = await withReauth(() =>
        api.post(`/invitations/${encodeURIComponent(inv.id)}/resend`, { schema: ResendResult }),
      );
      if (out.activationCode && out.username)
        setSheet({
          orgName,
          displayName: inv.displayName ?? out.username,
          username: out.username,
          activationCode: out.activationCode,
          recoveryCodes: null,
          expiresAt: out.expiresAt,
        });
      else setNotice(format(t.resent, { email: inv.email ?? "" }));
      loadInvitations();
    } catch (e) {
      if (!isReauthCancelled(e)) setError(toApiError(e).message);
    } finally {
      setBusy(null);
    }
  }

  async function revoke() {
    if (!revoking) return;
    setBusy(revoking.id);
    setError(null);
    try {
      await withReauth(() => api.delete(`/invitations/${encodeURIComponent(revoking.id)}`));
      setRevoking(null);
      setNotice(t.revoked);
      loadInvitations();
      members.reload();
    } catch (e) {
      if (!isReauthCancelled(e)) setError(toApiError(e).message);
    } finally {
      setBusy(null);
    }
  }

  if (sheet) return <ActivationSheet data={sheet} onDone={() => setSheet(null)} />;

  const open = invitations.status === "ready" ? invitations.items : [];
  const matched = (m: Member) =>
    open.some((i) => (i.email && i.email === m.email) || (i.username && i.username === m.username));
  const orphans = members.state.status === "ready" ? members.state.items.filter((m) => !matched(m)) : [];
  const loading = invitations.status === "loading" || members.state.status === "loading";

  return (
    <div className="flex flex-col gap-6">
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {loading ? <PageSkeleton /> : null}
      {invitations.status === "error" ? (
        <ErrorState body={invitations.message} onRetry={loadInvitations} />
      ) : null}
      {members.state.status === "error" ? (
        <ErrorState body={members.state.message} onRetry={members.reload} />
      ) : null}

      {!loading && open.length === 0 && orphans.length === 0 ? (
        <EmptyState icon={Mail} title={t.emptyPending} />
      ) : null}

      {open.length ? (
        <section aria-labelledby="open-invitations" className="flex flex-col gap-3">
          <h2 id="open-invitations" className="text-lg font-semibold">
            {t.openInvitations}
          </h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {open.map((inv) => {
              const name = invitationName(inv);
              return (
                <li key={inv.id} className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-card">
                  <div className="flex flex-col gap-1">
                    <p className="font-semibold break-words">{name}</p>
                    {inv.displayName && (inv.email || inv.username) ? (
                      <p className="text-sm break-all text-ink-muted">{inv.email ?? inv.username}</p>
                    ) : null}
                    <p className="text-sm">{roleSummary(inv.roles, branchNames)}</p>
                    <span className="flex flex-wrap gap-1.5">
                      <Badge tone="info">
                        {inv.kind === "email_invite" ? t.invitationEmail : t.invitationUsername}
                      </Badge>
                      {inv.expired ? (
                        <Badge tone="warning">{t.expired}</Badge>
                      ) : (
                        <Badge>{format(t.expires, { date: formatDate(inv.expiresAt) })}</Badge>
                      )}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      onClick={() => void resend(inv)}
                      loading={busy === inv.id}
                      aria-label={format(t.resendLabel, { name })}
                    >
                      {t.resend}
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setError(null);
                        setRevoking(inv);
                      }}
                      aria-label={format(t.revokeLabel, { name })}
                    >
                      {t.revoke}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {orphans.length ? (
        <section aria-labelledby="invited-orphans" className="flex flex-col gap-3">
          <div>
            <h2 id="invited-orphans" className="text-lg font-semibold">
              {t.invitedWithoutInvitation}
            </h2>
            <p className="text-sm text-ink-muted">{t.invitedWithoutInvitationHint}</p>
          </div>
          <MemberCards items={orphans} />
        </section>
      ) : null}

      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(o) => (o ? undefined : setRevoking(null))}
        title={format(t.revokeTitle, { name: revoking ? invitationName(revoking) : "" })}
        description={t.revokeBody}
        confirmLabel={t.revoke}
        variant="danger"
        busy={busy !== null}
        error={error}
        onConfirm={() => void revoke()}
      />
    </div>
  );
}
