/**
 * Public interface of the `students` module (Feature 002, contracts/internal-interfaces.md §2, research R2-01).
 * Other modules import ONLY from this file (dependency-cruiser `module-public-interface-only`).
 *
 * Sub-folders (plan.md "Project Structure"): core/ (students, enrollments, drafts, duplicates, codes, transfers,
 * assignments) · guardians/ (guardians, relationships, verification, parent links, ConsentSubjectDirectory adapter) ·
 * access/ (computeStudentLevels, assertStudentLevel, sensitive access, view marks) · records/ · documents/ ·
 * timeline/ · export/ · api/ (routes).
 *
 * Boundaries: `students` may import `consent` (consent gate) and `platform`/`authz`/`audit`/`tenancy` through their
 * index.ts; it must NOT import `imports` (rule `students-not-on-imports`).
 *
 * Skeleton only (T004): the interface is filled in by T028, T033 and the US1–US11 lanes.
 */
export const STUDENTS_MODULE = "students" as const;
