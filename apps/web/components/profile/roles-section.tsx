"use client";

import Link from "next/link";
import { useCurrentSession } from "@/components/shell/session-gate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { canSwitchRole, isCurrentChoice, roleChoices, ROUTES } from "@/lib/auth/routing";
import { format, vi } from "@/messages/vi";
import { ProfileSection } from "./section";

/** Roles the person holds, the one in use, and the switch when there is more than one (U9). */
export function RolesSection() {
  const { session } = useCurrentSession();
  const choices = roleChoices(session);
  return (
    <ProfileSection id="roles" title={vi.profile.rolesSection}>
      {choices.length === 0 ? (
        <p className="text-ink-muted">{vi.noOrg.body}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {choices.map((c) => (
            <li key={c.key} className="flex flex-col gap-1 rounded-control border border-line px-4 py-3">
              <span className="font-semibold break-words">
                {c.kind === "platform" ? vi.roleChooser.platformTitle : `${vi.roles[c.role]} · ${c.orgName}`}
              </span>
              {c.kind === "org" ? (
                <span className="text-sm text-ink-muted">
                  {c.branchNames.length
                    ? format(vi.roleChooser.branches, { names: c.branchNames.join(", ") })
                    : vi.roleChooser.orgWide}
                </span>
              ) : null}
              {isCurrentChoice(session, c) ? (
                <span>
                  <Badge tone="brand">{vi.account.currentRole}</Badge>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canSwitchRole(session) ? (
        <Button asChild variant="secondary" className="sm:self-start">
          <Link href={ROUTES.chooseRole}>{vi.shell.switchRole}</Link>
        </Button>
      ) : null}
    </ProfileSection>
  );
}
