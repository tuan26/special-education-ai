import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../../src/db/context.ts";
import type { TenantContext } from "../../../src/modules/authz/index.ts";
import {
  appendTimelineEvent,
  getTimelineEventType,
  queryTimeline,
  registerTimelineEventType,
  TIMELINE_TYPES_002,
} from "../../../src/modules/students/timeline/index.ts";
import { AppError } from "../../../src/shared/errors.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg, type OrgFixture } from "../../support/fixtures.ts";
import { assign, createStaff, insertStudent, type StaffFixture } from "../../support/students-fixtures.ts";

// T018 — FR-045, FR-046, FR-048, FR-049. Synthetic children only.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
let staff: StaffFixture;
let studentId: string;

const ctxOf = (
  userId: string,
  activeRole: TenantContext["activeRole"],
  branchId?: string,
): TenantContext => ({
  userId,
  organizationId: org.orgId,
  activeRole,
  scopes: branchId ? [{ kind: "branch", branchId }] : [{ kind: "org" }],
  requestId: "t-timeline",
  mfaVerified: true,
  lastAuthAt: new Date(),
});
const deps = { db: appDb };
const append = (ctx: TenantContext, type: string, params?: Record<string, string | number>) =>
  withDbContext(
    appDb,
    { organizationId: ctx.organizationId, userId: ctx.userId, activeRole: ctx.activeRole },
    (trx) =>
      appendTimelineEvent(trx, ctx, {
        type,
        studentId,
        occurredOn: "2026-11-20",
        source: "SYSTEM",
        refType: "student",
        refId: studentId,
        ...(params ? { params } : {}),
      }),
  );

beforeAll(async () => {
  org = await createOrg(admin, "Timeline");
  staff = await createStaff(admin, org, "tl");
  studentId = await insertStudent(admin, org, { label: "Dòng thời gian" });
  await assign(admin, org, studentId, staff.teacherAMembershipId, "lead_teacher");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("registry (FR-045, FR-046)", () => {
  it("every 002 event category of FR-046 is pre-registered, none at S3", () => {
    const required = [
      "student.profile.created",
      "student.enrollment.status_changed",
      "student.branch.transferred",
      "student.assignment.started",
      "student.assignment.ended",
      "student.assessment.added",
      "student.assessment.verified",
      "student.assessment.corrected",
      "student.assessment.superseded",
      "student.profile.updated",
      "student.document.added",
      "student.consent.recorded",
      "student.consent.withdrawn",
      "student.milestone.recorded",
    ];
    for (const t of required) expect(getTimelineEventType(t), t).toBeDefined();
    for (const t of TIMELINE_TYPES_002) expect(t.sensitivity).not.toBe("S3");
    expect(getTimelineEventType("student.consent.recorded")!.sensitivity).toBe("S1");
    expect(getTimelineEventType("student.assessment.added")!.sensitivity).toBe("S3M");
  });

  it("an S3 type cannot be registered; malformed types are refused", () => {
    expect(() =>
      registerTimelineEventType({
        type: "test.secret.added",
        ownerFeature: "002",
        sensitivity: "S3" as never,
        summaryKey: "timeline.test.secret",
        allowedParams: [],
      }),
    ).toThrow();
    expect(() =>
      registerTimelineEventType({
        type: "Bad Type",
        ownerFeature: "002",
        sensitivity: "S0",
        summaryKey: "x.y.z",
        allowedParams: [],
      }),
    ).toThrow();
  });
});

describe("append (FR-045, FR-049)", () => {
  it("an unregistered type is refused; params outside the allow-list are refused", async () => {
    const owner = ctxOf(org.ownerUserId, "owner");
    await expect(append(owner, "student.unknown.happened")).rejects.toThrow();
    await expect(append(owner, "student.profile.created", { freeText: "Nội dung tự do" })).rejects.toThrow();
  });

  it("the database never stores S3 events and rejects UPDATE/DELETE (append-only trigger)", async () => {
    const owner = ctxOf(org.ownerUserId, "owner");
    await append(owner, "student.profile.created");
    const ev = await admin
      .selectFrom("timeline_events")
      .select("id")
      .where("student_id", "=", studentId)
      .executeTakeFirstOrThrow();
    await expect(
      sql`update timeline_events set summary_key = 'timeline.changed' where id = ${ev.id}`.execute(admin),
    ).rejects.toThrow(/append-only/);
    await expect(sql`delete from timeline_events where id = ${ev.id}`.execute(admin)).rejects.toThrow(
      /append-only/,
    );
    await expect(
      sql`insert into timeline_events (id, organization_id, student_id, event_type, owner_feature, occurred_on, sensitivity,
            source_code, summary_key) values (gen_random_uuid(), ${org.orgId}, ${studentId}, 'student.secret.added', '002',
            current_date, 'S3', 'SYSTEM', 'timeline.secret')`.execute(admin),
    ).rejects.toThrow();
  });
});

describe("query (FR-048): filtered by the viewer's levels, hidden entirely", () => {
  it("teacher sees S0/S2 only; manager sees S1/S2F/S3M too; no count of hidden events; filters work", async () => {
    const owner = ctxOf(org.ownerUserId, "owner");
    await append(owner, "student.assignment.started", { careRole: "lead_teacher" }); // S0
    await append(owner, "student.consent.recorded"); // S1
    await append(owner, "student.milestone.recorded"); // S2
    await append(owner, "student.profile.family_updated"); // S2F
    await append(owner, "student.assessment.added"); // S3M

    const teacher = ctxOf(org.teacherAUserId, "teacher", org.branchA);
    const t = await queryTimeline(deps, teacher, studentId, {});
    const tTypes = t.items.map((i) => i.type);
    expect(tTypes).toContain("student.assignment.started");
    expect(tTypes).toContain("student.milestone.recorded");
    for (const hidden of [
      "student.consent.recorded",
      "student.profile.family_updated",
      "student.assessment.added",
    ])
      expect(tTypes).not.toContain(hidden);
    expect(Object.keys(t)).toEqual(["items", "nextCursor"]);
    expect(JSON.stringify(t)).not.toMatch(/consent|assessment|family/);

    const m = await queryTimeline(deps, owner, studentId, {});
    const mTypes = m.items.map((i) => i.type);
    for (const seen of [
      "student.consent.recorded",
      "student.profile.family_updated",
      "student.assessment.added",
    ])
      expect(mTypes).toContain(seen);

    const filtered = await queryTimeline(deps, owner, studentId, { types: ["student.consent.recorded"] });
    expect(filtered.items.every((i) => i.type === "student.consent.recorded")).toBe(true);
    const page = await queryTimeline(deps, owner, studentId, { limit: 2 });
    expect(page.items).toHaveLength(2);
    const next = await queryTimeline(deps, owner, studentId, { limit: 2, cursor: page.nextCursor! });
    expect(next.items[0]!.id).not.toBe(page.items[0]!.id);
    const empty = await queryTimeline(deps, owner, studentId, { from: "2027-01-01" });
    expect(empty.items).toHaveLength(0);
  });

  it("a viewer without access to the child gets 404 (no existence leak)", async () => {
    const other = ctxOf(staff.unassignedTeacherUserId, "teacher", org.branchA);
    const err = await queryTimeline(deps, other, studentId, {}).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).status).toBe(404);
  });
});
