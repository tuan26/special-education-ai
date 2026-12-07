import { execFileSync } from "node:child_process";

/**
 * SC-012 data volume (T159): tops each of the 7 seeded branches up to 200 synthetic children (1,400 in all), each with
 * details + an open enrollment; 25 more children of branch 1 are assigned to the branch's first teacher so the
 * teacher list has a realistic class load. Plain SQL as the database superuser inside the throwaway E2E container
 * (sea-e2e-pg); every row is is_synthetic and named "(GIẢ LẬP)". Never run against anything else.
 */
export function seedPerfChildren(env: Record<string, string>) {
  const sql = `
DO $$
DECLARE org uuid; owner_id uuid; b record; have int; i int; sid uuid; teacher_m uuid; nm text;
BEGIN
  SELECT id INTO org FROM organizations WHERE name = 'Trung tâm Sao Mai (giả lập)' AND is_synthetic;
  SELECT u.id INTO owner_id FROM users u WHERE u.email = 'chu.saomai@example.test';
  SELECT m.id INTO teacher_m FROM memberships m JOIN users u ON u.id = m.user_id
    WHERE u.email = 'giaovien.cn1.saomai@example.test';
  FOR b IN SELECT id, name, row_number() OVER (ORDER BY name) AS n FROM branches WHERE organization_id = org LOOP
    SELECT count(*) INTO have FROM students WHERE current_branch_id = b.id;
    FOR i IN 1..(200 - have) LOOP
      sid := gen_random_uuid();
      nm := 'Trẻ Hiệu Năng ' || b.n || '-' || i || ' (GIẢ LẬP)';
      INSERT INTO students (id, organization_id, student_code, full_name, name_search, birth_month,
        current_branch_id, enrollment_status, pseudonym_label, is_synthetic, created_by)
      VALUES (sid, org, 'PF' || b.n || lpad(i::text, 4, '0'), nm, lower(unaccent_free(nm)),
        date '2019-01-01' + ((i * 37) % 2000), b.id, 'active', upper(substr(md5(sid::text), 1, 10)), true, owner_id);
      INSERT INTO student_details (student_id, organization_id, date_of_birth, dob_precision, gender, updated_by)
      VALUES (sid, org, date '2019-01-01' + ((i * 37) % 2000), 'day', 'unspecified', owner_id);
      INSERT INTO enrollments (id, organization_id, student_id, branch_id, status, starts_on, created_by)
      VALUES (gen_random_uuid(), org, sid, b.id, 'active', date '2025-09-01', owner_id);
      IF b.name = 'Cơ sở Hoàn Kiếm' AND i <= 25 THEN
        INSERT INTO student_assignments (id, organization_id, student_id, membership_id, care_role, starts_on, assigned_by)
        VALUES (gen_random_uuid(), org, sid, teacher_m, 'teacher', date '2025-09-01', owner_id);
      END IF;
    END LOOP;
  END LOOP;
END $$;
SELECT count(*) AS total FROM students s JOIN organizations o ON o.id = s.organization_id
  WHERE o.name = 'Trung tâm Sao Mai (giả lập)';`;
  const fn = `CREATE OR REPLACE FUNCTION pg_temp.unaccent_free(t text) RETURNS text LANGUAGE sql AS $f$
    SELECT translate(t, 'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ',
      'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyydAAAAAAAAAAAAAAAAAEEEEEEEEEEEIIIIIOOOOOOOOOOOOOOOOOUUUUUUUUUUUYYYYYD') $f$;`;
  const out = execFileSync(
    "docker",
    [
      "exec",
      "-i",
      "-e",
      `PGPASSWORD=${env.POSTGRES_SUPERUSER_PASSWORD}`,
      "sea-e2e-pg",
      "psql",
      "-U",
      "postgres",
      "-d",
      "sea",
      "-v",
      "ON_ERROR_STOP=1",
      "-At",
    ],
    {
      input: fn + sql.replace(/unaccent_free\(/g, "pg_temp.unaccent_free("),
      stdio: ["pipe", "pipe", "pipe"],
    },
  ).toString();
  const total = Number(out.trim().split("\n").pop());
  if (total < 1400) throw new Error(`perf seed: only ${total} children`);
  return total;
}
