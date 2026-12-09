import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerStudentExporters } from "../../../src/modules/students/index.ts";
import { dbAs } from "../../support/db.ts";
import type { Browser } from "../../support/http.ts";
import { insertStudent } from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// FR-065 / contracts api-v1 §9: POST /exports `branchId?` narrows a student list export to one branch inside the
// caller's scope. Owner may pick any branch of the organization; a branch manager only their own (another branch →
// 404, audited by the 001 frame as not found); an unknown branch → 404; 001 keys (org_admin, audit_events) do not take
// a branch → 400. Without branchId the behaviour is unchanged (exports.test.ts).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let childA: string;
let childB: string;

async function exportCsv(b: Browser, body: Record<string, unknown>) {
  const res = await b.post("/api/v1/exports", { format: "csv", ...body });
  expect(res.statusCode, res.body).toBe(201);
  const id = res.json().id as string;
  await w.env.drain();
  const st = await b.get(`/api/v1/exports/${id}`);
  expect(st.json().status, st.body).toBe("ready");
  const link = await b.get(`/api/v1/exports/${id}/download`);
  expect(link.statusCode, link.body).toBe(302);
  return { id, csv: (await b.get(link.headers.location as string)).rawPayload.toString("utf8") };
}
const codeOf = async (id: string) =>
  (await admin.selectFrom("students").select("student_code").where("id", "=", id).executeTakeFirstOrThrow())
    .student_code;

beforeAll(async () => {
  w = await us1World(admin, appDb, "XuatTheoCN");
  registerStudentExporters({ storage: w.env.storage, now: () => w.env.clock.now() });
  childA = await insertStudent(admin, w.org, { label: "CN A" });
  childB = await insertStudent(admin, w.org, { branchId: w.org.branchB, label: "CN B" });
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("POST /exports branchId (student list exports)", () => {
  it("owner: branchId narrows every students.* list to that branch", async () => {
    const o = await w.as("owner");
    for (const exportKey of ["students.list", "students.enrollments", "students.pseudonymized"]) {
      const { id, csv } = await exportCsv(o, { exportKey, branchId: w.org.branchB });
      if (exportKey !== "students.pseudonymized") {
        expect(csv, exportKey).toContain(await codeOf(childB));
        expect(csv, exportKey).not.toContain(await codeOf(childA));
      }
      const req = await auditRows(admin, w.org.orgId, "export.requested", id);
      expect(req[0]?.reason).toBe(`${exportKey}:csv:branch`);
    }
    const all = await exportCsv(o, { exportKey: "students.list" });
    expect(all.csv).toContain(await codeOf(childA));
    expect(all.csv).toContain(await codeOf(childB));
  });

  it("list exports carry a branch code column (FR-078a, T192)", async () => {
    const o = await w.as("owner");
    await admin.updateTable("branches").set({ code: "XB-02" }).where("id", "=", w.org.branchB).execute();
    for (const exportKey of ["students.list", "students.enrollments"]) {
      const { csv } = await exportCsv(o, { exportKey, branchId: w.org.branchB });
      const [header, ...lines] = csv
        .replace(/^\uFEFF/, "")
        .split(/\r?\n/)
        .filter(Boolean);
      const cols = header!.split(",");
      const at = cols.indexOf("Mã chi nhánh");
      expect(at, exportKey).toBeGreaterThan(-1);
      expect(cols[at + 1], exportKey).toBe("Chi nhánh");
      expect(lines.length, exportKey).toBeGreaterThan(0);
      for (const l of lines) expect(l.split(",")[at], exportKey).toBe("XB-02");
    }
  });

  it("only children of the branch are logged as included in the export", async () => {
    const { id } = await exportCsv(await w.as("owner"), {
      exportKey: "students.list",
      branchId: w.org.branchA,
    });
    const included = (await auditRows(admin, w.org.orgId, "export.requested"))
      .filter(
        (r) => r.target_type === "student" && (r.after as { exportId?: string } | null)?.exportId === id,
      )
      .map((r) => r.target_id);
    expect(included).toContain(childA);
    expect(included).not.toContain(childB);
  });

  it("branch manager: own branch allowed, other branch → 404; unknown branch → 404", async () => {
    const m = await w.as("managerA");
    const own = await exportCsv(m, { exportKey: "students.list", branchId: w.org.branchA });
    expect(own.csv).toContain(await codeOf(childA));
    expect(own.csv).not.toContain(await codeOf(childB));
    const other = await m.post("/api/v1/exports", {
      exportKey: "students.list",
      format: "csv",
      branchId: w.org.branchB,
    });
    expect(other.statusCode).toBe(404);
    const unknown = await (
      await w.as("owner")
    ).post("/api/v1/exports", { exportKey: "students.list", format: "csv", branchId: uuidv7() });
    expect(unknown.statusCode).toBe(404);
  });

  it("001 export keys do not take a branch (400); without branchId they are unchanged", async () => {
    const o = await w.as("owner");
    for (const exportKey of ["org_admin", "audit_events"]) {
      const res = await o.post("/api/v1/exports", { exportKey, format: "csv", branchId: w.org.branchA });
      expect(res.statusCode, exportKey).toBe(400);
    }
    expect((await o.post("/api/v1/exports", { exportKey: "org_admin", format: "csv" })).statusCode).toBe(201);
  });
});
