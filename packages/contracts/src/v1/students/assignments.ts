import { z } from "zod";
import { CareRole, EnrollmentStatus } from "./students.ts";

/** US2 (T064) — assignments (contracts/api-v1.md §2, §1a). */
const DateOnly = z.iso.date();

export const StudentAssignment = z.object({
  id: z.uuid(),
  membershipId: z.uuid(),
  displayName: z.string(),
  careRole: CareRole,
  startsOn: DateOnly,
  endsOn: DateOnly.optional(),
  /** Full history only (owner / branch manager with includeEnded). */
  endReasonCode: z.string().optional(),
  assignedByName: z.string().optional(),
});
export const AddAssignmentRequest = z
  .object({ membershipId: z.uuid(), careRole: CareRole, startsOn: DateOnly, endsOn: DateOnly.optional() })
  .strict();
export const EndAssignmentRequest = z.object({ endsOn: DateOnly, reasonCode: z.literal("manual") }).strict();
export const AssignableMembersQuery = z.object({ careRole: CareRole });
export const AssignableMember = z.object({
  membershipId: z.uuid(),
  displayName: z.string(),
  role: z.enum(["teacher", "specialist"]),
  activeStudentCount: z.number().int().min(0),
});
export const MyStudentsResponse = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      studentCode: z.string(),
      fullName: z.string(),
      preferredName: z.string().optional(),
      birthMonth: DateOnly,
      status: EnrollmentStatus,
      isSynthetic: z.boolean(),
      careRoles: z.array(CareRole),
    }),
  ),
});
