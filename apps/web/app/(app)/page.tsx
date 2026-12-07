"use client";

import { Building2 } from "lucide-react";
import { ManagementOverview } from "@/components/management/overview";
import { MyChildrenView } from "@/components/students/my-children";
import { RecoveryBanner } from "@/components/shell/recovery-banner";
import { useCurrentSession } from "@/components/shell/session-gate";
import { EmptyState } from "@/components/ui/feedback";
import { groupForRole } from "@/lib/navigation";
import { format, vi } from "@/messages/vi";

const HOME = {
  teacher: vi.home.teacher,
  specialist: vi.home.specialist,
  parent: vi.home.parent,
  management: vi.home.manager,
} as const;

/**
 * Role home (U1: today's work first). Management sees quick counts that lead to work; other roles get
 * a real empty state until their modules arrive. Missing recovery methods are flagged first.
 */
export default function HomePage() {
  const { session } = useCurrentSession();
  const greeting = format(vi.home.greeting, { name: session.user.displayName });

  // MFA-pending sessions and sessions without a chosen role never reach here (SessionGate redirects).
  const role = session.activeRole;
  if (!role) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold">{greeting}</h1>
        <EmptyState icon={Building2} title={vi.noOrg.title} body={vi.noOrg.body} />
      </div>
    );
  }
  const group = groupForRole(role);
  const copy = HOME[group];
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-ink-muted">{greeting}</p>
        <h1 className="text-2xl font-bold">{copy.title}</h1>
      </div>
      <RecoveryBanner session={session} />
      {group === "management" ? (
        <ManagementOverview />
      ) : group === "parent" ? (
        <MyChildrenView />
      ) : (
        <EmptyState title={copy.emptyTitle} body={copy.emptyBody} />
      )}
    </div>
  );
}
