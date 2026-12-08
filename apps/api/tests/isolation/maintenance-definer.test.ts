import { type Kysely, type Transaction, sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../src/db/context.ts";
import type { DB } from "../../src/db/types.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import { insertStudent } from "../support/students-fixtures.ts";

// Founder D-35 (2026-12-06): the controlled maintenance functions of migration 0026 are the ONLY way past the
// append-only / immutable guards; each serves one child of the caller's organization and re-checks role + level.
// No generic write path: internal helpers and the maintenance window are unreachable for application roles.
// Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
const jobDb = dbAs("app_job");
const platformDb = dbAs("app_platform");
let org: OrgFixture;
let other: OrgFixture;

beforeAll(async () => {
  org = await createOrg(admin, "BaoTri");
  other = await createOrg(admin, "BaoTriKhac");
});
afterAll(async () => {
  await Promise.all([admin.destroy(), appDb.destroy(), jobDb.destroy(), platformDb.destroy()]);
});

const as = <T>(
  db: Kysely<DB>,
  o: OrgFixture,
  userId: string,
  role: string | null,
  fn: (t: Transaction<DB>) => Promise<T>,
) => withDbContext(db, { organizationId: o.orgId, userId, activeRole: role as never }, fn);

const errCode = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return (e as { code?: string }).code ?? "error";
  }
};

describe("no generic write path (D-35)", () => {
  it("internal helpers and the maintenance window are not reachable by any application role", async () => {
    const fns = [
      "app_maintenance_open(text)",
      "app_maintenance_close()",
      "students_removal_blockers(uuid, uuid, uuid)",
      "students_remove_child_internal(uuid, uuid)",
      "students_transfer_apply_internal(uuid, uuid)",
      // T195 (0030): merge plan internals.
      "students_merge_plan_internal(uuid, uuid, uuid)",
      "students_merge_guard(uuid, uuid)",
      "students_merge_state(text, text)",
    ];
    for (const f of fns)
      for (const role of ["app_user", "app_job", "app_platform"]) {
        const { rows } = await sql<{ ok: boolean }>`
          select has_function_privilege(${role}, ${f}, 'EXECUTE') as ok`.execute(admin);
        expect(rows[0]?.ok, `${role} ${f}`).toBe(false);
      }
    const grants: Record<string, string[]> = {
      "students_merge(uuid, uuid, jsonb, text)": ["app_user"],
      "students_merge_preview(uuid, uuid)": ["app_user"],
      "students_delete_mistaken(uuid)": ["app_user"],
      "students_apply_transfer(uuid)": ["app_user"],
      "imports_undo_created_student(uuid, uuid)": ["app_job"],
      "platform_expired_export_files(integer)": ["app_job"],
      "platform_mark_exports_expired(uuid[])": ["app_job"],
      "students_platform_transfers_daily()": ["app_job"],
    };
    for (const [f, allowed] of Object.entries(grants))
      for (const role of ["app_user", "app_job", "app_platform"]) {
        const { rows } = await sql<{ ok: boolean }>`
          select has_function_privilege(${role}, ${f}, 'EXECUTE') as ok`.execute(admin);
        expect(rows[0]?.ok, `${role} ${f}`).toBe(allowed.includes(role));
      }
    for (const role of ["app_user", "app_job", "app_platform"])
      for (const p of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
        const { rows } = await sql<{ ok: boolean }>`
          select has_table_privilege(${role}, 'maintenance_windows', ${p}) as ok`.execute(admin);
        expect(rows[0]?.ok, `${role} ${p}`).toBe(false);
      }
  });

  it("a session cannot forge the window: timeline stays append-only for the owner role", async () => {
    const sid = await insertStudent(admin, org, { label: "Chỉ Ghi Thêm" });
    await admin
      .insertInto("timeline_events")
      .values({
        id: crypto.randomUUID(),
        organization_id: org.orgId,
        student_id: sid,
        event_type: "student.profile.created",
        owner_feature: "002",
        occurred_on: "2026-12-01",
        sensitivity: "S0",
        source_code: "SYSTEM",
        actor_user_id: org.ownerUserId,
        summary_key: "timeline.student.profile.created",
        summary_params: "{}",
      })
      .execute();
    const code = await errCode(
      as(appDb, org, org.ownerUserId, "owner", async (trx) => {
        await sql`select set_config('app.d35_op', 'merge', true)`.execute(trx);
        await sql`delete from timeline_events where student_id = ${sid}::uuid`.execute(trx);
      }),
    );
    expect(code).not.toBe("ok");
    expect(
      await admin.selectFrom("timeline_events").select("id").where("student_id", "=", sid).execute(),
    ).toHaveLength(1);
  });

  it("merge / delete refuse other organizations' children, non-manager roles and app_job", async () => {
    const mine = await insertStudent(admin, org, { label: "Của Mình", status: "intake" });
    const mine2 = await insertStudent(admin, org, { label: "Của Mình 2", status: "intake" });
    const theirs = await insertStudent(admin, other, { label: "Của Người Khác", status: "intake" });
    // T195 (0030): the merge takes the choices + the preview fingerprint; the preview has the same guards.
    const merge = (db: Kysely<DB>, role: string, a: string, b: string) =>
      as(db, org, role === "owner" ? org.ownerUserId : org.teacherAUserId, role, (trx) =>
        sql`select students_merge(${a}::uuid, ${b}::uuid, '{}'::jsonb, 'x')`.execute(trx),
      );
    const preview = (db: Kysely<DB>, role: string, a: string, b: string) =>
      as(db, org, role === "owner" ? org.ownerUserId : org.teacherAUserId, role, (trx) =>
        sql`select students_merge_preview(${a}::uuid, ${b}::uuid)`.execute(trx),
      );
    for (const call of [merge, preview]) {
      expect(await errCode(call(appDb, "owner", mine, theirs))).toBe("42501");
      expect(await errCode(call(appDb, "owner", theirs, mine))).toBe("42501");
      expect(await errCode(call(appDb, "teacher", mine, mine2))).toBe("42501");
      expect(await errCode(call(jobDb, "owner", mine, mine2))).toBe("42501");
    }
    // A wrong fingerprint never merges (P0033), even for the owner of both children.
    expect(await errCode(merge(appDb, "owner", mine, mine2))).toBe("P0033");
    expect(
      await errCode(
        as(appDb, org, org.ownerUserId, "owner", (trx) =>
          sql`select students_delete_mistaken(${theirs}::uuid)`.execute(trx),
        ),
      ),
    ).toBe("42501");
    expect(
      await errCode(
        as(appDb, org, org.teacherAUserId, "teacher", (trx) =>
          sql`select students_delete_mistaken(${mine}::uuid)`.execute(trx),
        ),
      ),
    ).toBe("42501");
    expect(
      await admin.selectFrom("students").select("id").where("id", "in", [mine, mine2, theirs]).execute(),
    ).toHaveLength(3);
  });

  it("import undo function: only app_job, only a child of that batch — otherwise false and nothing changes", async () => {
    const sid = await insertStudent(admin, org, { label: "Không Phải Nhập", status: "intake" });
    const asJob = await as(jobDb, org, org.ownerUserId, "owner", async (trx) => {
      const { rows } = await sql<{ ok: boolean }>`
        select imports_undo_created_student(${sid}::uuid, ${crypto.randomUUID()}::uuid) as ok`.execute(trx);
      return rows[0]!.ok;
    });
    expect(asJob).toBe(false);
    expect(
      await errCode(
        as(appDb, org, org.ownerUserId, "owner", (trx) =>
          sql`select imports_undo_created_student(${sid}::uuid, ${crypto.randomUUID()}::uuid)`.execute(trx),
        ),
      ),
    ).toBe("42501");
    expect(await admin.selectFrom("students").select("id").where("id", "=", sid).execute()).toHaveLength(1);
  });

  it("platform export / transfer functions refuse a tenant context", async () => {
    const code = await errCode(
      as(jobDb, org, org.ownerUserId, null, (trx) =>
        sql`select * from platform_expired_export_files(10)`.execute(trx),
      ),
    );
    expect(code).not.toBe("ok");
    const code2 = await errCode(
      as(jobDb, org, org.ownerUserId, null, (trx) =>
        sql`select * from students_platform_transfers_daily()`.execute(trx),
      ),
    );
    expect(code2).not.toBe("ok");
  });
});
