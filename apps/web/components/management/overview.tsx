"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/feedback";
import { api } from "@/lib/api/instance";
import { BranchList, InvitationList, MemberPage, Org } from "@/lib/api/org-schemas";
import { can } from "@/lib/org/roles";
import { format, vi } from "@/messages/vi";
import { SingleOwnerAdvice } from "./settings";
import { useActor } from "./use-actor";

const t = vi.overview;
interface Stat {
  key: string;
  label: string;
  value: string | null;
  href: string;
}

const countOf = (items: unknown[], next: string | null | undefined) =>
  next ? format(t.atLeast, { n: items.length }) : String(items.length);

/** Management overview (U1): cheap counts that point to work, and the single-owner advice (D-24a). */
export function ManagementOverview() {
  const actor = useActor();
  const [stats, setStats] = useState<Stat[]>([]);
  const [failed, setFailed] = useState(false);
  const [singleOwner, setSingleOwner] = useState(false);
  const canInvite = can(actor, "member.invite");
  const canMembers = can(actor, "member.read");
  const canBranches = can(actor, "branch.read");
  const isOwner = actor.activeRole === "owner";

  useEffect(() => {
    const jobs: Promise<Stat[]>[] = [];
    if (canInvite)
      jobs.push(
        api.get("/invitations", { schema: InvitationList }).then((r) => [
          {
            key: "pending",
            label: t.pendingInvitations,
            value: String(r.items.filter((i) => !i.expired).length),
            href: "/nhan-su?tab=cho-kich-hoat",
          },
          {
            key: "expired",
            label: t.expiredInvitations,
            value: String(r.items.filter((i) => i.expired).length),
            href: "/nhan-su?tab=cho-kich-hoat",
          },
        ]),
      );
    if (canMembers) {
      for (const [status, label, tab] of [
        ["active", t.activeMembers, "dang-lam-viec"],
        ["deactivated", t.deactivatedMembers, "da-vo-hieu-hoa"],
      ] as const)
        jobs.push(
          api
            .get("/members", { query: { status, limit: 100 }, schema: MemberPage })
            .then((r) => [
              { key: status, label, value: countOf(r.items, r.nextCursor), href: `/nhan-su?tab=${tab}` },
            ]),
        );
    }
    if (canBranches)
      jobs.push(
        api
          .get("/branches", { query: { status: "active" }, schema: BranchList })
          .then((r) => [
            { key: "branches", label: t.activeBranches, value: String(r.items.length), href: "/chi-nhanh" },
          ]),
      );
    if (!jobs.length) return;
    setStats([{ key: "loading", label: "", value: null, href: "" }]);
    Promise.allSettled(jobs).then((results) => {
      const ok = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
      setFailed(results.some((r) => r.status === "rejected"));
      setStats(ok);
    });
    if (isOwner)
      api
        .get("/org", { schema: Org })
        .then((o) => setSingleOwner(o.singleOwnerWarning))
        .catch(() => undefined);
  }, [canInvite, canMembers, canBranches, isOwner]);

  if (!stats.length && !singleOwner) return null;
  const loading = stats.length === 1 && stats[0]!.value === null;

  return (
    <div className="flex flex-col gap-4">
      {singleOwner ? <SingleOwnerAdvice /> : null}
      {loading ? (
        <div role="status" className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <span className="sr-only">{vi.common.loading}</span>
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : stats.length ? (
        <section aria-labelledby="stats">
          <h2 id="stats" className="sr-only">
            {t.statsLabel}
          </h2>
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {stats.map((s) => (
              <li key={s.key}>
                <Link
                  href={s.href}
                  className="flex min-h-24 flex-col justify-between gap-2 rounded-card bg-surface p-4 shadow-card hover:ring-2 hover:ring-brand"
                >
                  <span className="text-sm text-ink-muted">{s.label}</span>
                  <span className="text-3xl font-bold text-ink">{s.value}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {failed ? <p className="text-sm text-ink-muted">{t.loadError}</p> : null}
    </div>
  );
}
