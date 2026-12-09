import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import { createStaff, insertStudent } from "../support/students-fixtures.ts";
import { previewAndMerge, us1World, type Us1World } from "../support/us1.ts";

// T195 (FR-006a, Hiến chương VI): a merge never crosses organizations or branches out of scope. The preview and the
// merge answer 404 (indistinguishable from a missing child) for another organization's child as source OR kept
// profile, and for a child of a branch the manager does not manage; nothing changes. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let other: OrgFixture;

beforeAll(async () => {
  w = await us1World(admin, appDb, "GopKhacToChuc");
  other = await createOrg(admin, "GopToChucKhac");
  await createStaff(admin, other, "GopToChucKhac");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("merge across organizations / branches", () => {
  it("another organization's child (either side) → 404 for preview and merge; nothing changes", async () => {
    const mine = await insertStudent(admin, w.org, { label: "Gộp Của Mình" });
    const theirs = await insertStudent(admin, other, { label: "Gộp Của Họ" });
    const owner = await w.as("owner");
    for (const [s, t] of [
      [mine, theirs],
      [theirs, mine],
    ] as const) {
      const p = await owner.post(`/api/v1/students/${s}/merge-preview`, { mergeIntoId: t });
      expect(p.statusCode, p.body).toBe(404);
      const m = await owner.post(`/api/v1/students/${s}/merge`, {
        mergeIntoId: t,
        reason: "duplicate_profile",
        previewToken: "x".repeat(40),
        choices: {},
      });
      expect(m.statusCode, m.body).toBe(404);
    }
    const rows = await admin
      .selectFrom("students")
      .select(["id", "enrollment_status", "version"])
      .where("id", "in", [mine, theirs])
      .execute();
    expect(rows.every((r) => r.enrollment_status === "active" && r.version === 1)).toBe(true);
  });

  it("a branch manager needs rights on BOTH profiles: a child of another branch → 404", async () => {
    const a = await insertStudent(admin, w.org, { label: "Gộp CN A" });
    const b = await insertStudent(admin, w.org, { label: "Gộp CN B", branchId: w.org.branchB });
    const manager = await w.as("managerA");
    const { preview } = await previewAndMerge(manager, a, b);
    expect(preview.statusCode).toBe(404);
    const back = await previewAndMerge(manager, b, a);
    expect(back.preview.statusCode).toBe(404);
    // The owner (both branches) may.
    const ok = await previewAndMerge(await w.as("owner"), a, b);
    expect(ok.merge.statusCode, ok.merge.body).toBe(200);
  });
});
