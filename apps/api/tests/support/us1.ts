import type { Kysely } from "kysely";
import type { DB } from "../../src/db/types.ts";
import { registerStudentsModule } from "../../src/modules/students/index.ts";
import { signIn } from "./auth.ts";
import { createOrg, type OrgFixture } from "./fixtures.ts";
import { Browser, createTestApp } from "./http.ts";
import { createStaff, type StaffFixture } from "./students-fixtures.ts";

/**
 * US1/US2 HTTP fixture (Lane A): one synthetic organization (two branches, every role) on the real app.
 * Browsers are signed in lazily so each test file pays only for the roles it uses.
 */
export interface Us1World {
  env: Awaited<ReturnType<typeof createTestApp>>;
  org: OrgFixture;
  staff: StaffFixture;
  as(role: Us1Role): Promise<Browser>;
}
export type Us1Role =
  | "owner"
  | "managerA"
  | "managerB"
  | "adminStaff"
  | "teacherA"
  | "freeTeacher"
  | "leadSpecialist"
  | "freeSpecialist"
  | "parent";

export async function us1World(
  admin: Kysely<DB>,
  appDb: Kysely<DB>,
  label: string,
  opts: { logDestination?: NodeJS.WritableStream } = {},
): Promise<Us1World> {
  const org = await createOrg(admin, label);
  const staff = await createStaff(admin, org, label);
  // Same startup wiring as the API process (access provider, consent directory, student jobs).
  registerStudentsModule({ db: appDb });
  const env = await createTestApp(appDb, undefined, opts);
  const users: Record<Us1Role, string> = {
    owner: org.ownerUserId,
    managerA: org.managerAUserId,
    managerB: staff.managerBUserId,
    adminStaff: staff.adminStaffUserId,
    teacherA: org.teacherAUserId,
    freeTeacher: staff.unassignedTeacherUserId,
    leadSpecialist: staff.leadSpecialistUserId,
    freeSpecialist: staff.unassignedSpecialistUserId,
    parent: staff.parentUserId,
  };
  const cache = new Map<Us1Role, Promise<Browser>>();
  return {
    env,
    org,
    staff,
    as(role) {
      let b = cache.get(role);
      if (!b) {
        b = signIn(admin, new Browser(env.app), env.clock, users[role]);
        cache.set(role, b);
      }
      return b;
    },
  };
}

/** A valid US1 create body (synthetic name, FR-001's 4 required fields). */
export const newChild = (branchId: string, over: Record<string, unknown> = {}) => ({
  fullName: "Nguyễn Văn Giả (GIẢ LẬP)",
  dateOfBirth: "2020-05-17",
  dobPrecision: "day",
  branchId,
  startsOn: "2026-12-01",
  ...over,
});

/** Audit rows of `action` targeting `targetId` (admin connection). */
export const auditRows = (admin: Kysely<DB>, orgId: string, action: string, targetId?: string) => {
  let q = admin
    .selectFrom("audit_events")
    .selectAll()
    .where("organization_id", "=", orgId)
    .where("action", "=", action);
  if (targetId) q = q.where("target_id", "=", targetId);
  return q.execute();
};

/**
 * T195 (FR-006a): preview then merge `sourceId` INTO `targetId`; every conflicting field keeps the kept profile's
 * value unless `choices` says otherwise. Returns both responses.
 */
export async function previewAndMerge(
  b: Browser,
  sourceId: string,
  targetId: string,
  extra: { choices?: Record<string, "kept" | "merged">; skipFill?: string[]; reason?: string } = {},
) {
  const preview = await b.post(`/api/v1/students/${sourceId}/merge-preview`, { mergeIntoId: targetId });
  if (preview.statusCode !== 200) return { preview, merge: preview };
  const p = preview.json() as { previewToken: string; fields: { field: string; state: string }[] };
  const choices: Record<string, "kept" | "merged"> = {};
  for (const f of p.fields) if (f.state === "conflict") choices[f.field] = extra.choices?.[f.field] ?? "kept";
  const merge = await b.post(`/api/v1/students/${sourceId}/merge`, {
    mergeIntoId: targetId,
    reason: extra.reason ?? "duplicate_profile",
    previewToken: p.previewToken,
    choices,
    ...(extra.skipFill ? { skipFill: extra.skipFill } : {}),
  });
  return { preview, merge };
}
