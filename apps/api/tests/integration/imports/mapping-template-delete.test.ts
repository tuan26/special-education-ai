import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { us1World, type Us1World } from "../../support/us1.ts";

// FR-057 (Lane A2): a mapping template can be deleted by its creator or the owner (migration 0026 DELETE grant +
// policy limited to the organization and import roles); anyone else gets 404. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;

beforeAll(async () => {
  w = await us1World(admin, appDb, "XoaMau");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const mapping = {
  columns: [{ header: "Họ tên", field: "student.fullName" }],
  dateFormat: "dmy",
  s2SourceCodes: {},
};

async function create(role: "managerA" | "adminStaff", name: string): Promise<string> {
  const r = await (await w.as(role)).post("/api/v1/import-mapping-templates", { name, mapping });
  expect(r.statusCode, r.body).toBe(201);
  return r.json().id as string;
}

describe("DELETE /import-mapping-templates/{id}", () => {
  it("creator deletes own template; other import users → 404; owner deletes anyone's; teacher → 404", async () => {
    const mine = await create("managerA", "Mẫu của QL (GIẢ LẬP)");
    expect(
      (await (await w.as("adminStaff")).delete(`/api/v1/import-mapping-templates/${mine}`)).statusCode,
    ).toBe(404);
    expect(
      (await (await w.as("teacherA")).delete(`/api/v1/import-mapping-templates/${mine}`)).statusCode,
    ).toBe(404);
    const ok = await (await w.as("managerA")).delete(`/api/v1/import-mapping-templates/${mine}`);
    expect(ok.statusCode, ok.body).toBe(204);
    const other = await create("adminStaff", "Mẫu của HC (GIẢ LẬP)");
    expect((await (await w.as("owner")).delete(`/api/v1/import-mapping-templates/${other}`)).statusCode).toBe(
      204,
    );
    const left = await admin
      .selectFrom("import_mapping_templates")
      .select("id")
      .where("id", "in", [mine, other])
      .execute();
    expect(left).toEqual([]);
    expect((await (await w.as("owner")).delete(`/api/v1/import-mapping-templates/${other}`)).statusCode).toBe(
      404,
    );
  });
});
