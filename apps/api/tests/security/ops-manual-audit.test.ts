import { execFile } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { type Kysely, sql } from "kysely";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { createMigratorDb } from "../../src/db/migrator.ts";
import type { DB } from "../../src/db/types.ts";
import { STUDENT_AUDIT_ACTIONS } from "../../src/modules/students/index.ts";
import {
  assertScriptAllowed,
  type ManualOperationInput,
  runManualOperation,
} from "../../src/modules/students/ops/manual-operation.ts";
import { dbAs, poolConfig } from "../support/db.ts";
import { TEST_PASSWORDS } from "../support/db-info.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import { insertStudent } from "../support/students-fixtures.ts";

// T198 (FR-074, FR-064, FR-006; runbooks R3.4 / R6.4): manual erasure and manual split are audited as
// `ops.manual_erasure` / `ops.manual_split` in the SAME transaction as the reviewed script, with identifiers, scope,
// reason code and approver only — never personal content — and the audit stays after the personal data is erased.
// Synthetic data only (GIẢ LẬP).
const run = promisify(execFile);
const admin = dbAs("admin");
let owner: Kysely<DB>;
let org: OrgFixture;
const GUARDIAN_NAME = "Phụ Huynh Xóa (GIẢ LẬP)";
const GUARDIAN_PHONE = "+84900111222";

beforeAll(async () => {
  owner = createMigratorDb(poolConfig("app_migrator")) as unknown as Kysely<DB>;
  org = await createOrg(admin, "OpsThuCong");
});
afterAll(async () => {
  await Promise.all([admin.destroy(), owner.destroy()]);
});

async function childWithGuardian(label: string) {
  const studentId = await insertStudent(admin, org, { label, status: "intake" });
  const guardianId = uuidv7();
  const relationshipId = uuidv7();
  await admin
    .insertInto("guardians")
    .values({
      id: guardianId,
      organization_id: org.orgId,
      full_name: GUARDIAN_NAME,
      name_search: "phu huynh xoa (gia lap)",
      phone_e164: GUARDIAN_PHONE,
      created_by: org.ownerUserId,
    })
    .execute();
  await admin
    .insertInto("guardian_relationships")
    .values({
      id: relationshipId,
      organization_id: org.orgId,
      student_id: studentId,
      guardian_id: guardianId,
      relation_type: "mother",
      recorded_by: org.ownerUserId,
    })
    .execute();
  // An earlier business event about the child (written like the app does: ids only).
  await sql`select audit_append(${uuidv7()}::uuid, ${org.orgId}::uuid, ${org.branchA}::uuid, 'user',
    ${org.ownerUserId}::uuid, 'student.created', 'student', ${studentId}::uuid, 'success', null,
    ${JSON.stringify({ status: "intake" })}::jsonb, null, null, null, null)`.execute(admin);
  return { studentId, guardianId, relationshipId };
}

const erase = (studentId: string) =>
  `-- Reviewed script (synthetic): remove the child created by mistake and everything attached.\n` +
  `select students_remove_child_internal('${org.orgId}'::uuid, '${studentId}'::uuid);\n`;

function input(over: Partial<ManualOperationInput> & { studentId: string }): ManualOperationInput {
  return {
    kind: "erasure",
    organizationId: org.orgId,
    scope: { students: [over.studentId] },
    reason: "guardian_request",
    approvalRef: "PHIEU-2026-001",
    approverUserId: org.ownerUserId,
    operator: "Vận hành giả lập",
    script: erase(over.studentId),
    ...over,
  };
}

const auditFor = (studentId: string) =>
  admin.selectFrom("audit_events").selectAll().where("target_id", "=", studentId).orderBy("seq").execute();
const exists = async (table: "students" | "guardians", id: string) =>
  !!(await admin.selectFrom(table).select("id").where("id", "=", id).executeTakeFirst());

const PERSONAL = [/GIẢ LẬP/, /Phụ Huynh/, /900111222/, /2020-03-14/, /Tiếng Việt/];

describe("ops.manual_erasure (R3.4, FR-064)", () => {
  it("is registered in the 002 audit catalog with ops.manual_split", () => {
    expect(STUDENT_AUDIT_ACTIONS).toContain("ops.manual_erasure");
    expect(STUDENT_AUDIT_ACTIONS).toContain("ops.manual_split");
  });

  it("erases the data and writes ids + scope + reason + approver only; earlier audit stays; chain intact", async () => {
    const c = await childWithGuardian("Xoa1");
    const out = await runManualOperation(
      owner,
      input({
        studentId: c.studentId,
        scope: {
          students: [c.studentId],
          guardians: [c.guardianId],
          guardian_relationships: [c.relationshipId],
        },
      }),
    );
    expect(out.dryRun).toBe(false);
    expect(out.scriptSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(await exists("students", c.studentId)).toBe(false);
    expect(await exists("guardians", c.guardianId)).toBe(false);

    const events = await auditFor(c.studentId);
    expect(events.map((e) => e.action)).toEqual(["student.created", "ops.manual_erasure"]);
    const ev = events[1]!;
    expect(ev.id).toBe(out.auditId);
    expect(ev.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(ev).toMatchObject({
      organization_id: org.orgId,
      branch_id: org.branchA,
      actor_type: "platform_admin",
      actor_user_id: null,
      target_type: "student",
      target_id: c.studentId,
      outcome: "success",
      reason: "guardian_request",
      before: null,
      user_agent_summary: "cli",
    });
    expect(ev.after).toEqual({
      scope: {
        students: [c.studentId],
        guardians: [c.guardianId],
        guardian_relationships: [c.relationshipId],
      },
      approvalRef: "PHIEU-2026-001",
      approvedBy: org.ownerUserId,
      operator: "Vận hành giả lập",
      scriptSha256: out.scriptSha256,
      count: 3,
    });
    const text = JSON.stringify(events);
    for (const p of PERSONAL) expect(text, String(p)).not.toMatch(p);
    const { rows } = await sql<{
      seq: string | null;
    }>`select audit_verify_chain(${org.orgId}::uuid) as seq`.execute(admin);
    expect(rows[0]!.seq).toBeNull();
  });

  it("a failing script, a script touching the audit, or a dry run changes nothing and audits nothing", async () => {
    const c = await childWithGuardian("Xoa2");
    const before = (await auditFor(c.studentId)).length;
    await expect(
      runManualOperation(
        owner,
        input({ studentId: c.studentId, script: erase(c.studentId) + "select 1/0;" }),
      ),
    ).rejects.toThrow(/division by zero/);
    await expect(
      runManualOperation(
        owner,
        input({
          studentId: c.studentId,
          script: erase(c.studentId) + `delete from audit_events where target_id = '${c.studentId}';`,
        }),
      ),
    ).rejects.toThrow(/append-only/);
    const dry = await runManualOperation(owner, input({ studentId: c.studentId, dryRun: true }));
    expect(dry).toMatchObject({ dryRun: true, auditId: null });
    expect(await exists("students", c.studentId)).toBe(true);
    expect(await exists("guardians", c.guardianId)).toBe(true);
    expect((await auditFor(c.studentId)).length).toBe(before);
  });

  it("refuses free-text reasons, names in the scope, unknown tables, a non-owner approver, bad tickets", async () => {
    const c = await childWithGuardian("Xoa3");
    const bad: Partial<ManualOperationInput>[] = [
      { scope: { students: ["Trẻ Xoa3 (GIẢ LẬP)"] } },
      { scope: { audit_events: [c.studentId] } },
      { scope: {} },
      { approverUserId: org.teacherAUserId },
      { approvalRef: "Mẹ bé yêu cầu xóa" },
      { kind: "split", reason: "mistaken_merge", keptStudentId: c.studentId },
    ];
    for (const b of bad)
      await expect(
        runManualOperation(owner, input({ studentId: c.studentId, ...b })),
        JSON.stringify(b),
      ).rejects.toThrow();
    // The TypeScript reason check runs first; the database refuses free text on its own as well.
    await expect(
      runManualOperation(owner, input({ studentId: c.studentId, reason: "Mẹ bé Xoa3 yêu cầu" })),
    ).rejects.toThrow(/reason/);
    await expect(
      owner.transaction().execute(async (trx) => {
        await sql`select ops_manual_begin('erasure', ${org.orgId}::uuid, ${c.studentId}::uuid)`.execute(trx);
        await sql`select ops_manual_record('erasure', ${org.orgId}::uuid, ${c.studentId}::uuid, null, ${JSON.stringify(
          {
            students: [c.studentId],
          },
        )}::jsonb, 'Mẹ bé Xoa3 yêu cầu', 'PHIEU-1', ${org.ownerUserId}::uuid, 'op', ${"a".repeat(64)}, null, ${uuidv7()}::uuid)`.execute(
          trx,
        );
      }),
    ).rejects.toThrow(/allowed codes/);
    // The audit id must be a UUID v7 from the application (never a random v4 generated in SQL).
    await expect(
      owner.transaction().execute(async (trx) => {
        await sql`select ops_manual_begin('erasure', ${org.orgId}::uuid, ${c.studentId}::uuid)`.execute(trx);
        await sql`select ops_manual_record('erasure', ${org.orgId}::uuid, ${c.studentId}::uuid, null, ${JSON.stringify(
          {
            students: [c.studentId],
          },
        )}::jsonb, 'guardian_request', 'PHIEU-1', ${org.ownerUserId}::uuid, 'op', ${"a".repeat(64)}, null,
          gen_random_uuid())`.execute(trx);
      }),
    ).rejects.toThrow(/UUID v7/);
    // Without ops_manual_begin in the same transaction there is no audit (and no maintenance window).
    await expect(
      sql`select ops_manual_record('erasure', ${org.orgId}::uuid, ${c.studentId}::uuid, null, ${JSON.stringify(
        {
          students: [c.studentId],
        },
      )}::jsonb, 'guardian_request', 'PHIEU-1', ${org.ownerUserId}::uuid, 'op', ${"a".repeat(64)}, null, ${uuidv7()}::uuid)`.execute(
        owner,
      ),
    ).rejects.toThrow(/ops_manual_begin/);
    expect(await exists("students", c.studentId)).toBe(true);
    expect((await auditFor(c.studentId)).map((e) => e.action)).toEqual(["student.created"]);
  });

  it("rejects scripts with transaction control before touching the database", () => {
    for (const s of [
      "commit;",
      "select 1; COMMIT;",
      "rollback;",
      "begin; select 1;",
      "select 1;\n  end;",
      "savepoint a;",
    ])
      expect(() => assertScriptAllowed(s), s).toThrow(/transaction control/);
    expect(() => assertScriptAllowed("-- only a comment")).toThrow(/empty/);
    expect(() =>
      assertScriptAllowed(
        "update students set version = case when version > 0 then version else 1 end;\n" +
          "do $$ begin perform 1; end $$;",
      ),
    ).not.toThrow();
  });

  it("no application role can run the manual operation functions", async () => {
    for (const f of [
      "ops_manual_begin(text, uuid, uuid)",
      "ops_manual_record(text, uuid, uuid, uuid, jsonb, text, text, uuid, text, text, uuid, uuid)",
    ])
      for (const role of ["app_user", "app_job", "app_platform"]) {
        const { rows } = await sql<{ ok: boolean }>`
          select has_function_privilege(${role}, ${f}, 'EXECUTE') as ok`.execute(admin);
        expect(rows[0]?.ok, `${role} ${f}`).toBe(false);
      }
  });
});

describe("ops.manual_split (R6.4, FR-006)", () => {
  it("restores the merged profile, moves records back and audits ids + kept profile + approver", async () => {
    const kept = await insertStudent(admin, org, { label: "Giu" });
    const c = await childWithGuardian("Tach");
    // Simulated wrong merge (synthetic): the relationship was moved to the kept profile, source marked merged.
    await admin
      .updateTable("guardian_relationships")
      .set({ student_id: kept })
      .where("id", "=", c.relationshipId)
      .execute();
    await admin
      .updateTable("students")
      .set({ enrollment_status: "merged", merged_into_id: kept })
      .where("id", "=", c.studentId)
      .execute();
    // Split needs the merged (source) profile.
    await expect(
      runManualOperation(
        owner,
        input({
          kind: "split",
          reason: "mistaken_merge",
          studentId: kept,
          keptStudentId: c.studentId,
          script: "select 1;",
        }),
      ),
    ).rejects.toThrow(/merged/);
    const script =
      `update students set enrollment_status = 'intake', merged_into_id = null where id = '${c.studentId}';\n` +
      `update guardian_relationships set student_id = '${c.studentId}' where id = '${c.relationshipId}';\n`;
    const out = await runManualOperation(
      owner,
      input({
        kind: "split",
        reason: "mistaken_merge",
        studentId: c.studentId,
        keptStudentId: kept,
        approverUserId: org.ownerUserId,
        approvalRef: "PHIEU-2026-002",
        scope: { students: [c.studentId], guardian_relationships: [c.relationshipId] },
        script,
      }),
    );
    const s = await admin
      .selectFrom("students")
      .select(["enrollment_status", "merged_into_id"])
      .where("id", "=", c.studentId)
      .executeTakeFirstOrThrow();
    expect(s).toEqual({ enrollment_status: "intake", merged_into_id: null });
    const ev = (await auditFor(c.studentId)).find((e) => e.action === "ops.manual_split")!;
    expect(ev.id).toBe(out.auditId);
    expect(ev.reason).toBe("mistaken_merge");
    expect(ev.after).toMatchObject({
      keptStudentId: kept,
      approvedBy: org.ownerUserId,
      approvalRef: "PHIEU-2026-002",
      scope: { students: [c.studentId], guardian_relationships: [c.relationshipId] },
    });
    for (const p of PERSONAL) expect(JSON.stringify(ev), String(p)).not.toMatch(p);
  });
});

describe("runbook CLI", () => {
  function cli(args: string[]) {
    const info = inject("db");
    return run("npx", ["tsx", "src/modules/students/cli/manual-operation.ts", ...args], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_HOST: info.host,
        DATABASE_PORT: String(info.port),
        DATABASE_NAME: info.database,
        DB_MIGRATOR_PASSWORD: TEST_PASSWORDS.migrator,
        SEA_OPERATOR: "Vận hành giả lập",
      },
    });
  }

  it("ops:manual-erasure: dry run first (no change), then the real run audits; bad input exits 2", async () => {
    const c = await childWithGuardian("Cli");
    const dir = mkdtempSync(join(tmpdir(), "sea-ops-"));
    writeFileSync(
      join(dir, "scope.json"),
      JSON.stringify({ students: [c.studentId], guardians: [c.guardianId] }),
    );
    writeFileSync(join(dir, "script.sql"), erase(c.studentId));
    const base = [
      "erasure",
      "--",
      "--org",
      org.orgId,
      "--student",
      c.studentId,
      "--scope",
      join(dir, "scope.json"),
      "--script",
      join(dir, "script.sql"),
      "--reason",
      "created_by_mistake",
      "--approval",
      "PHIEU-2026-003",
      "--approver",
      org.ownerUserId,
    ];
    const code = await cli(["erasure", "--org", "x"]).then(
      () => 0,
      (e: { code?: number }) => e.code ?? -1,
    );
    expect(code).toBe(2);
    const dry = await cli([...base, "--dry-run"]);
    expect(dry.stdout).toMatch(/Chạy thử xong/);
    expect(await exists("students", c.studentId)).toBe(true);
    const real = await cli(base);
    expect(real.stdout).toMatch(/ops\.manual_erasure/);
    expect(await exists("students", c.studentId)).toBe(false);
    const ev = (await auditFor(c.studentId)).find((e) => e.action === "ops.manual_erasure")!;
    expect(ev.reason).toBe("created_by_mistake");
    expect(ev.after).toMatchObject({ operator: "Vận hành giả lập", approvalRef: "PHIEU-2026-003" });
  });
});
