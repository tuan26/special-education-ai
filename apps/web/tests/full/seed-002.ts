import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Accounts created by `pnpm db:seed:synthetic` (apps/api/src/db/seed/students-synthetic.ts). Synthetic only. */
export const SEED_PASSWORD = "Demo giả lập 2026!";
export const SEED_ORG = "Trung tâm Sao Mai (giả lập)";
export const SEED_USERS = {
  owner: "chu.saomai@example.test",
  manager: "quanly.cn1.saomai@example.test",
  specialist: "chuyengia.cn1.saomai@example.test",
  specialist2: "chuyengia2.cn1.saomai@example.test",
  teacher: "giaovien.cn1.saomai@example.test",
  adminStaff: "hanhchinh.cn1.saomai@example.test",
  parent: "phuhuynh.cn1.saomai@example.test",
} as const;
export type SeedUser = keyof typeof SEED_USERS;

const HERE = dirname(fileURLToPath(import.meta.url));
export const stateFile = (user: SeedUser) => join(HERE, `.auth-002-${user}.json`);

/** Read-only lookup in the throwaway E2E database (sea-e2e-pg) to pick synthetic records for a scenario. */
export function psql(sql: string): string[] {
  const state = JSON.parse(readFileSync(join(HERE, ".state.json"), "utf8")) as {
    env: Record<string, string>;
  };
  return execFileSync(
    "docker",
    [
      "exec",
      "-e",
      `PGPASSWORD=${state.env.POSTGRES_SUPERUSER_PASSWORD}`,
      "sea-e2e-pg",
      "psql",
      "-U",
      "postgres",
      "-d",
      "sea",
      "-At",
      "-F",
      "|",
      "-c",
      sql,
    ],
    { stdio: "pipe" },
  )
    .toString()
    .trim()
    .split("\n")
    .filter(Boolean);
}

/** Children of branch 1 ("Cơ sở Hoàn Kiếm") seen by the seeded teacher and lead specialist of that branch. */
export function pickChildren() {
  const base = `FROM students s JOIN branches b ON b.id = s.current_branch_id
    JOIN student_assignments a ON a.student_id = s.id AND a.ends_on IS NULL
    JOIN memberships m ON m.id = a.membership_id JOIN users u ON u.id = m.user_id
    WHERE b.name = 'Cơ sở Hoàn Kiếm' AND s.full_name NOT LIKE '%E2E%'
      AND EXISTS (SELECT 1 FROM consent_records r JOIN consent_record_items i ON i.record_id = r.id
        WHERE r.student_id = s.id AND i.purpose_code = 'M1_EDUCATION_RECORD' AND i.decision = 'granted')
      AND NOT EXISTS (SELECT 1 FROM consent_records r JOIN consent_record_items i ON i.record_id = r.id
        WHERE r.student_id = s.id AND i.purpose_code = 'M1_EDUCATION_RECORD' AND i.decision = 'withdrawn')`;
  const teacherChild = psql(
    `SELECT s.id ${base} AND u.email = '${SEED_USERS.teacher}' AND a.care_role = 'lead_teacher' ORDER BY s.full_name LIMIT 1`,
  )[0]!;
  const specialistChild = psql(
    `SELECT s.id ${base} AND u.email = '${SEED_USERS.specialist}' AND a.care_role = 'lead_specialist'
       AND EXISTS (SELECT 1 FROM external_assessments e WHERE e.student_id = s.id)
     ORDER BY s.full_name LIMIT 1`,
  )[0];
  return { teacherChild, specialistChild: specialistChild ?? teacherChild };
}

export const membershipOf = (email: string) =>
  psql(`SELECT m.id FROM memberships m JOIN users u ON u.id = m.user_id WHERE u.email = '${email}'`)[0]!;
export const seedFormVersion = () =>
  psql(`SELECT f.id FROM consent_form_versions f JOIN organizations o ON o.id = f.organization_id
        WHERE o.name = '${SEED_ORG}' LIMIT 1`)[0]!;
export const seedBranch = (name = "Cơ sở Hoàn Kiếm") =>
  psql(`SELECT id FROM branches WHERE name = '${name}'`)[0]!;
