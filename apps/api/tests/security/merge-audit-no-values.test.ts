import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../support/db.ts";
import { insertStudent } from "../support/students-fixtures.ts";
import { previewAndMerge, us1World, type Us1World } from "../support/us1.ts";

// T195 (FR-006a, FR-074, Hiến chương II): a merge's audit trail carries IDs, counts, the reason code and the NAMES
// of the chosen fields — never a value of either profile. The preview token carries IDs, a fingerprint and field
// names only. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;

const VALUES = {
  srcName: "Tên Rất Riêng Nguồn Zeta (GIẢ LẬP)",
  srcNick: "Biệt Danh Zeta (GIẢ LẬP)",
  srcLanguage: "Ngôn Ngữ Zeta (GIẢ LẬP)",
  dstLanguage: "Ngôn Ngữ Omega (GIẢ LẬP)",
  srcNote: "Ghi Chú Zeta Nhạy Cảm (GIẢ LẬP)",
  srcDob: "2019-02-13",
};

beforeAll(async () => {
  w = await us1World(admin, appDb, "GopKhongGiaTri");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("merge audit without values", () => {
  it("audit events and the preview token contain no value of either profile", async () => {
    const src = await insertStudent(admin, w.org, { label: "Bảo Mật Nguồn" });
    const dst = await insertStudent(admin, w.org, { label: "Bảo Mật Đích" });
    await admin
      .updateTable("students")
      .set({
        full_name: VALUES.srcName,
        name_search: "ten rat rieng nguon zeta",
        preferred_name: VALUES.srcNick,
      })
      .where("id", "=", src)
      .execute();
    await admin
      .updateTable("student_details")
      .set({ home_language: VALUES.srcLanguage, admin_note: VALUES.srcNote, date_of_birth: VALUES.srcDob })
      .where("student_id", "=", src)
      .execute();
    await admin
      .updateTable("student_details")
      .set({ home_language: VALUES.dstLanguage })
      .where("student_id", "=", dst)
      .execute();
    const owner = await w.as("owner");
    const { preview, merge } = await previewAndMerge(owner, src, dst, {
      choices: { full_name: "merged", home_language: "merged", date_of_birth: "merged" },
    });
    expect(merge.statusCode, merge.body).toBe(200);
    const token = (preview.json() as { previewToken: string }).previewToken;
    const payload = Buffer.from(token.split(".")[0]!, "base64url").toString("utf8");
    const audits = await admin
      .selectFrom("audit_events")
      .select(["action", "before", "after", "reason"])
      .where("organization_id", "=", w.org.orgId)
      .where("target_id", "in", [src, dst])
      .execute();
    expect(audits.some((a) => a.action === "student.merged")).toBe(true);
    const text = JSON.stringify(audits);
    for (const v of [...Object.values(VALUES), "GIẢ LẬP", "Zeta", "Omega"]) {
      expect(text, v).not.toContain(v);
      expect(payload, v).not.toContain(v);
    }
    expect(text).toContain("home_language");
  });
});
