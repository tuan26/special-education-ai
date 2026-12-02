"use client";

import type { OrgRole } from "@sea/contracts";
import { SelectField } from "@/components/ui/field";
import { branchChoices, branchRule, type ActorContext, type BranchLite } from "@/lib/org/roles";
import { vi } from "@/messages/vi";

export interface RoleDraft {
  role: OrgRole | "";
  /** "" = not chosen yet; "org" = whole organization. */
  branch: string;
}

export const emptyRoleDraft = (roles: readonly OrgRole[]): RoleDraft => ({
  role: roles[0] ?? "",
  branch: "",
});

/** Branch value for the API, or undefined while a required branch is not chosen. */
export function draftBranchId(d: RoleDraft): string | null | undefined {
  if (!d.role) return undefined;
  const rule = branchRule(d.role);
  if (rule === "none") return null;
  if (d.branch === "org") return null;
  if (d.branch) return d.branch;
  return undefined;
}

/**
 * Role + branch choice limited to what the actor may assign (mirror of the API rules). When only one
 * branch is possible it is pre-selected; owner never asks for a branch.
 */
export function RoleFields({
  actor,
  roles,
  branches,
  value,
  onChange,
  error,
  label = vi.member.role,
}: {
  actor: ActorContext;
  roles: readonly OrgRole[];
  branches: readonly BranchLite[];
  value: RoleDraft;
  onChange: (value: RoleDraft) => void;
  error?: string | undefined;
  label?: string;
}) {
  const choices = value.role ? branchChoices(actor, value.role, branches) : { orgWide: false, branches: [] };
  const rule = value.role ? branchRule(value.role) : "none";
  const branchOptions = [
    ...(choices.orgWide && rule !== "none" ? [{ value: "org", label: vi.common.orgWide }] : []),
    ...choices.branches.map((b) => ({ value: b.id, label: b.name })),
  ];
  const single = branchOptions.length === 1 ? branchOptions[0]!.value : null;

  function pickRole(role: OrgRole) {
    const next = branchChoices(actor, role, branches);
    const options = [...(next.orgWide ? ["org"] : []), ...next.branches.map((b) => b.id)];
    // Keep the branch when still valid; pre-select when there is only one choice.
    const keep = options.includes(value.branch) ? value.branch : options.length === 1 ? options[0]! : "";
    onChange({ role, branch: branchRule(role) === "none" ? "" : keep });
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <SelectField
        label={label}
        className="sm:flex-1"
        value={value.role}
        onChange={(e) => pickRole(e.target.value as OrgRole)}
        options={roles.map((r) => ({ value: r, label: vi.roles[r] }))}
      />
      {rule !== "none" ? (
        <SelectField
          label={vi.member.branch}
          className="sm:flex-1"
          value={value.branch || single || ""}
          onChange={(e) => onChange({ ...value, branch: e.target.value })}
          error={error}
          options={[...(single ? [] : [{ value: "", label: vi.member.chooseBranch }]), ...branchOptions]}
        />
      ) : null}
    </div>
  );
}

/** Applies the single-option default so validation sees what the select shows. */
export function resolveDraft(actor: ActorContext, branches: readonly BranchLite[], d: RoleDraft): RoleDraft {
  if (!d.role || d.branch) return d;
  const c = branchChoices(actor, d.role, branches);
  const options = [...(c.orgWide ? ["org"] : []), ...c.branches.map((b) => b.id)];
  return options.length === 1 && branchRule(d.role) !== "none" ? { ...d, branch: options[0]! } : d;
}
