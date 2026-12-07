import { z } from "zod";

/**
 * US9 (Lane E, T144) — per-child access history (FR-074 → FR-077, contracts/api-v1.md §7). Events only: who, when,
 * which action/section, outcome, branch at the time of the event. Never child content or names of the child.
 */
export const AccessLogQuery = z
  .object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    action: z
      .string()
      .regex(/^[a-z][a-z0-9_.]{1,79}$/)
      .optional(),
    cursor: z
      .string()
      .regex(/^\d{1,19}$/)
      .optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

export const AccessLogItem = z.object({
  id: z.uuid(),
  occurredAt: z.iso.datetime(),
  actorName: z.string().nullable(),
  actorType: z.enum(["user", "system", "platform_admin"]),
  action: z.string(),
  outcome: z.enum(["success", "denied", "failure"]),
  section: z.string().optional(),
  reason: z.string().optional(),
  branchName: z.string().nullable(),
});
export const AccessLogPage = z.object({ items: z.array(AccessLogItem), nextCursor: z.string().nullable() });
