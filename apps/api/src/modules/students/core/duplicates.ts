import { type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import { AppError } from "../../../shared/errors.ts";

/**
 * Duplicate candidates (T047, FR-005, R2-12) over the whole organization through `students_find_duplicates`
 * (SECURITY DEFINER, minimal output). Out-of-scope candidates expose only the code and the branch name; the child id
 * is returned only when the caller already sees the child (S0). Never merges anything.
 */
export interface DuplicateCandidate {
  studentId?: string;
  studentCode: string;
  branchName: string;
  inScope: boolean;
}

export class PossibleDuplicateError extends AppError {
  constructor(readonly candidates: DuplicateCandidate[]) {
    super(409, "possible_duplicate", "Có thể đã có hồ sơ của trẻ này");
  }
}

export async function findDuplicates(
  trx: Transaction<DB>,
  q: {
    nameSearch: string | null;
    dateOfBirth: string | null;
    dobPrecision: "day" | "month" | null;
    phoneE164: string | null;
    code: string | null;
    excludeStudentId?: string;
  },
): Promise<DuplicateCandidate[]> {
  const rows = (
    await sql<{ student_id: string; student_code: string; branch_id: string; in_scope: boolean }>`
      select * from students_find_duplicates(${q.nameSearch}, ${q.dateOfBirth}::date, ${q.dobPrecision},
        ${q.phoneE164}, ${q.code})`.execute(trx)
  ).rows.filter((r) => r.student_id !== q.excludeStudentId);
  if (rows.length === 0) return [];
  const branches = await trx
    .selectFrom("branches")
    .select(["id", "name"])
    .where(
      "id",
      "in",
      rows.map((r) => r.branch_id),
    )
    .execute();
  const nameOf = new Map(branches.map((b) => [b.id, b.name]));
  const seen = new Set<string>();
  return rows
    .filter((r) => !seen.has(r.student_id) && seen.add(r.student_id))
    .map((r) => ({
      ...(r.in_scope ? { studentId: r.student_id } : {}),
      studentCode: r.student_code,
      branchName: nameOf.get(r.branch_id) ?? "",
      inScope: r.in_scope,
    }));
}
