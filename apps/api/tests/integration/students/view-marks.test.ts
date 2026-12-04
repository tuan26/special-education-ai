import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../../src/db/context.ts";
import type { TenantContext } from "../../../src/modules/authz/index.ts";
import { recordStudentView, VIEW_MARK_WINDOW_MS } from "../../../src/modules/students/index.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg, type OrgFixture } from "../../support/fixtures.ts";
import { createStaff, insertStudent, type StaffFixture } from "../../support/students-fixtures.ts";

// T034 (FR-075, TC-14): S1–S2 views are logged at most once per (user, child, section) per 15 minutes; the event
// targets the child, carries its current branch and only the section name (no child data).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
let staff: StaffFixture;
let sid: string;
const t0 = new Date("2026-12-04T03:00:00Z");
const at = (ms: number) => new Date(t0.getTime() + ms);

const ctxOf = (userId: string, activeRole: TenantContext["activeRole"]): TenantContext => ({
  userId,
  organizationId: org.orgId,
  activeRole,
  scopes: [{ kind: "org" }],
  requestId: `view-${userId.slice(-6)}`,
  mfaVerified: true,
  lastAuthAt: t0,
});
const view = (ctx: TenantContext, section: string, now: Date) =>
  withDbContext(
    appDb,
    { organizationId: ctx.organizationId, userId: ctx.userId, activeRole: ctx.activeRole },
    (trx) => recordStudentView(trx, ctx, { studentId: sid, section, now }),
  );
const events = () =>
  admin
    .selectFrom("audit_events")
    .select(["action", "actor_user_id", "target_type", "target_id", "branch_id", "after"])
    .where("organization_id", "=", org.orgId)
    .where("action", "in", ["student.viewed", "student.section.viewed"])
    .orderBy("created_at")
    .execute();

beforeAll(async () => {
  org = await createOrg(admin, "ViewMarks");
  staff = await createStaff(admin, org, "ViewMarks");
  sid = await insertStudent(admin, org, { label: "Xem gộp" });
});
afterAll(async () => Promise.all([admin.destroy(), appDb.destroy()]));

describe("aggregated view log (15 minutes)", () => {
  it("logs the first view, skips repeats inside the window, logs again after it", async () => {
    const owner = ctxOf(org.ownerUserId, "owner");
    expect(await view(owner, "profile", at(0))).toBe(true);
    expect(await view(owner, "profile", at(60_000))).toBe(false);
    expect(await view(owner, "profile", at(VIEW_MARK_WINDOW_MS - 1))).toBe(false);
    expect(await view(owner, "profile", at(VIEW_MARK_WINDOW_MS))).toBe(true);
    // Another section and another user are counted separately.
    expect(await view(owner, "development", at(VIEW_MARK_WINDOW_MS + 1))).toBe(true);
    const manager = ctxOf(org.managerAUserId, "branch_manager");
    expect(await view(manager, "development", at(VIEW_MARK_WINDOW_MS + 2))).toBe(true);
    const ev = await events();
    expect(ev.map((e) => e.action)).toEqual([
      "student.viewed",
      "student.viewed",
      "student.section.viewed",
      "student.section.viewed",
    ]);
    for (const e of ev) {
      expect(e).toMatchObject({ target_type: "student", target_id: sid, branch_id: org.branchA });
      expect(Object.keys((e.after ?? {}) as object)).toEqual(["section"]);
      expect(JSON.stringify(e)).not.toContain("GIẢ LẬP");
    }
  });

  it("marks are private to their user (RLS): another user neither reads nor resets them", async () => {
    const owner = ctxOf(org.ownerUserId, "owner");
    const lead = ctxOf(staff.leadSpecialistUserId, "specialist");
    const seen = await withDbContext(
      appDb,
      { organizationId: org.orgId, userId: lead.userId, activeRole: "specialist" },
      (trx) => trx.selectFrom("student_view_marks").select("user_id").execute(),
    );
    expect(seen.every((r) => r.user_id === lead.userId)).toBe(true);
    expect(await view(owner, "profile", at(VIEW_MARK_WINDOW_MS + 5))).toBe(false);
  });

  it("rejects a malformed section name", async () => {
    await expect(view(ctxOf(org.ownerUserId, "owner"), "Hồ sơ", at(0))).rejects.toThrow(/section/);
  });
});
