"use client";

import { Building2 } from "lucide-react";
import { useCurrentSession } from "@/components/shell/session-gate";
import { Alert, EmptyState } from "@/components/ui/feedback";
import { displayRole } from "@/lib/api/session";
import { groupForRole } from "@/lib/navigation";
import { format, vi } from "@/messages/vi";

const HOME = {
  teacher: vi.home.teacher,
  specialist: vi.home.specialist,
  parent: vi.home.parent,
  management: vi.home.manager,
} as const;

/** Role home (U1: today's work first). Data-bearing widgets arrive with their modules; until then, a real empty state. */
export default function HomePage() {
  const { session } = useCurrentSession();
  const greeting = format(vi.home.greeting, { name: session.user.displayName });

  if (session.mfaPending) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold">{greeting}</h1>
        <Alert tone="warning" title={vi.mfaPending.title}>
          {vi.auth.mfa.setupRequired}
        </Alert>
      </div>
    );
  }

  const role = displayRole(session);
  if (!role) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold">{greeting}</h1>
        <EmptyState icon={Building2} title={vi.noOrg.title} body={vi.noOrg.body} />
      </div>
    );
  }
  const copy = HOME[groupForRole(role)];
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-ink-muted">{greeting}</p>
        <h1 className="text-2xl font-bold">{copy.title}</h1>
      </div>
      <EmptyState title={copy.emptyTitle} body={copy.emptyBody} />
    </div>
  );
}
