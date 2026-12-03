import type { OrgRole } from "@sea/contracts";

/** Tenant context of an authenticated request or job (contracts/internal-interfaces.md §1). */
export type Scope = { kind: "org" } | { kind: "branch"; branchId: string };

export interface TenantContext {
  readonly userId: string;
  readonly organizationId: string;
  readonly activeRole: OrgRole;
  readonly scopes: readonly Scope[];
  readonly requestId: string;
  readonly mfaVerified: boolean;
  readonly lastAuthAt: Date;
  /** False when the account lacks the two recovery methods required for administrative powers (FR-013c(a)). */
  readonly recoveryReady?: boolean;
}
