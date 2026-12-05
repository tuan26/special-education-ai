import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { Kysely, PostgresDialect, sql } from "kysely";
import pg from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DB } from "../../../src/db/types.ts";
import type { TenantContext } from "../../../src/modules/authz/index.ts";
import {
  ConsentRequiredError,
  ConsentWithdrawnDuringJobError,
  assertProcessing,
  checkProcessing,
  getConsentStates,
  getDataControls,
  openConsentCheckpoint,
  registerConsentSubjectDirectory,
  resetConsentSubjectDirectory,
  type PurposeCode,
} from "../../../src/modules/consent/index.ts";
import {
  insertConsent,
  insertFormVersion,
  insertGuardianRelationship,
  rlsConsentDirectory,
} from "../../support/consent-fixtures.ts";
import { dbAs, poolConfig } from "../../support/db.ts";
import { addMember, createOrg, createUser, type OrgFixture } from "../../support/fixtures.ts";
import {
  createStaff,
  createStudentWorld,
  insertStudent,
  type StaffFixture,
  type StudentWorld,
} from "../../support/students-fixtures.ts";

// T013 (TC-25, FR-017, FR-017a, FR-017b): the shared consent gate is fail-closed; M5 (AI) is blocked when consent
// is missing/refused/withdrawn/conflicting or when real data is locked for a non-synthetic child; nothing in the
// gate (or in 002 access code) can call an AI service. All data is synthetic.
const admin = dbAs("admin");
const appUser = dbAs("app_user");
const platform = dbAs("app_platform");
let org: OrgFixture;
let staff: StaffFixture;
let w: StudentWorld;
let form: string;

const tctx = (orgId: string, userId: string, activeRole: TenantContext["activeRole"] | null): TenantContext =>
  ({
    userId,
    organizationId: orgId,
    activeRole,
    scopes: [{ kind: "org" }],
    requestId: "consent-gate-test",
    mfaVerified: true,
    lastAuthAt: new Date(),
  }) as TenantContext;
const owner = () => tctx(org.orgId, org.ownerUserId, "owner");

/** A fresh child with a verified guardian A (and optionally B) holding consent authority. */
async function child(label: string) {
  const sid = await insertStudent(admin, org, { label });
  const a = await insertGuardianRelationship(admin, org.orgId, sid, org.ownerUserId);
  const b = await insertGuardianRelationship(admin, org.orgId, sid, org.ownerUserId);
  const rec = (rel: string, items: Record<string, "granted" | "refused" | "withdrawn">, secondsAgo = 0) =>
    insertConsent(admin, org.orgId, sid, rel, form, org.ownerUserId, items, secondsAgo);
  return { sid, a, b, rec };
}

beforeAll(async () => {
  org = await createOrg(admin, "ConsentGate");
  staff = await createStaff(admin, org, "ConsentGate");
  w = await createStudentWorld(admin, org, staff); // M1, M2, M3 granted (form w.formVersionId); M4, M5 none
  form = await insertFormVersion(admin, org.orgId, org.ownerUserId);
});
afterAll(async () => Promise.all([admin.destroy(), appUser.destroy(), platform.destroy()]));
beforeEach(() => registerConsentSubjectDirectory(rlsConsentDirectory));
afterEach(() => resetConsentSubjectDirectory());

describe("checkProcessing — states (FR-017, FR-019, FR-020)", () => {
  it("granted purposes are allowed with the form version; purposes never recorded are consent_missing", async () => {
    for (const p of ["M1_EDUCATION_RECORD", "M2_HEALTH_RECORD", "M3_CHILD_PHOTO"] as const)
      expect(await checkProcessing(appUser, owner(), w.studentId, p), p).toEqual({
        allowed: true,
        formVersionId: w.formVersionId,
      });
    for (const p of ["M4_GUARDIAN_ONLINE_SHARING", "M5_AI_PROCESSING"] as const)
      expect(await checkProcessing(appUser, owner(), w.studentId, p), p).toEqual({
        allowed: false,
        reason: "consent_missing",
      });
  });

  it("refused, withdrawn and conflicting (two guardians) purposes are denied with their reason", async () => {
    const c = await child("Gate states");
    await c.rec(
      c.a,
      { M1_EDUCATION_RECORD: "granted", M2_HEALTH_RECORD: "granted", M3_CHILD_PHOTO: "refused" },
      30,
    );
    await c.rec(c.a, { M1_EDUCATION_RECORD: "withdrawn" }, 20);
    await c.rec(c.b, { M2_HEALTH_RECORD: "refused" }, 10);
    const ck = (p: PurposeCode) => checkProcessing(appUser, owner(), c.sid, p);
    expect(await ck("M1_EDUCATION_RECORD")).toEqual({ allowed: false, reason: "consent_withdrawn" });
    expect(await ck("M2_HEALTH_RECORD")).toEqual({ allowed: false, reason: "consent_conflict" });
    expect(await ck("M3_CHILD_PHOTO")).toEqual({ allowed: false, reason: "consent_refused" });
  });

  it("a teacher assigned to the child gets the same answer (gate does not depend on reading consent records)", async () => {
    const t = tctx(org.orgId, org.teacherAUserId, "teacher");
    expect((await checkProcessing(appUser, t, w.studentId, "M1_EDUCATION_RECORD")).allowed).toBe(true);
  });
});

describe("TS ↔ SQL agreement on which relationships count (T012 rule, cross-checked by the gate)", () => {
  it("a grant from a relationship that became restricted or unverified no longer counts → consent_missing", async () => {
    for (const change of [
      { status: "restricted", restriction_reason_code: "court_order" },
      { relation_type: "father" },
    ]) {
      const c = await child(`Gate rel ${Object.keys(change)[0]}`);
      await c.rec(c.a, { M1_EDUCATION_RECORD: "granted" });
      expect((await checkProcessing(appUser, owner(), c.sid, "M1_EDUCATION_RECORD")).allowed).toBe(true);
      // relation_type change → trigger resets verification (FR-028)
      await admin
        .updateTable("guardian_relationships")
        .set(change as never)
        .where("id", "=", c.a)
        .execute();
      expect(await checkProcessing(appUser, owner(), c.sid, "M1_EDUCATION_RECORD")).toEqual({
        allowed: false,
        reason: "consent_missing", // not "unknown": TS and SQL agree
      });
      const state = await sql<{
        s: string;
      }>`select consent_state_internal(${c.sid}::uuid, 'M1_EDUCATION_RECORD') as s`.execute(admin);
      expect(state.rows[0]!.s).toBe("none");
    }
  });

  it("a refusal from a restricted relationship still makes a conflict; an ended relationship is ignored", async () => {
    const c = await child("Gate rel refusal");
    await c.rec(c.a, { M1_EDUCATION_RECORD: "granted", M2_HEALTH_RECORD: "granted" }, 20);
    await c.rec(c.b, { M1_EDUCATION_RECORD: "refused", M2_HEALTH_RECORD: "refused" }, 10);
    await admin
      .updateTable("guardian_relationships")
      .set({ status: "restricted", restriction_reason_code: "court_order" })
      .where("id", "=", c.b)
      .execute();
    expect(await checkProcessing(appUser, owner(), c.sid, "M1_EDUCATION_RECORD")).toEqual({
      allowed: false,
      reason: "consent_conflict",
    });
    await admin
      .updateTable("guardian_relationships")
      .set({ status: "ended", ends_on: sql`current_date` as never })
      .where("id", "=", c.b)
      .execute();
    expect((await checkProcessing(appUser, owner(), c.sid, "M1_EDUCATION_RECORD")).allowed).toBe(true);
  });
});

describe("M5 — AI processing (FR-017a, TC-25)", () => {
  it("is denied when missing, refused, withdrawn or conflicting — for every role, even on synthetic children", async () => {
    const cases: [string, (c: Awaited<ReturnType<typeof child>>) => Promise<void>, string][] = [
      ["missing", async () => {}, "consent_missing"],
      ["refused", async (c) => void (await c.rec(c.a, { M5_AI_PROCESSING: "refused" })), "consent_refused"],
      [
        "withdrawn",
        async (c) => {
          await c.rec(c.a, { M5_AI_PROCESSING: "granted" }, 20);
          await c.rec(c.a, { M5_AI_PROCESSING: "withdrawn" }, 10);
        },
        "consent_withdrawn",
      ],
      [
        "conflict",
        async (c) => {
          await c.rec(c.a, { M5_AI_PROCESSING: "granted" }, 20);
          await c.rec(c.b, { M5_AI_PROCESSING: "refused" }, 10);
        },
        "consent_conflict",
      ],
    ];
    for (const [name, setup, reason] of cases) {
      const c = await child(`M5 ${name}`);
      await setup(c);
      for (const ctx of [owner(), tctx(org.orgId, org.managerAUserId, "branch_manager")])
        expect(
          await checkProcessing(appUser, ctx, c.sid, "M5_AI_PROCESSING"),
          `${name}/${ctx.activeRole}`,
        ).toEqual({
          allowed: false,
          reason,
        });
    }
  });

  it("is blocked while real data is locked for a NON-synthetic child, and follows the lock", async () => {
    // Non-synthetic organization (as production will be). Data is still fake ("GIẢ LẬP"); the platform enables
    // real data only to create the row, then locks it again.
    const realOrg = uuidv7();
    await admin
      .insertInto("organizations")
      .values({
        id: realOrg,
        name: "Tổ chức không giả lập (kiểm thử)",
        display_name: "Tổ chức không giả lập (kiểm thử)",
        contact_email: null,
        contact_phone: null,
        address: null,
        logo_file_id: null,
        is_synthetic: false,
        session_policy: "{}",
        settings: "{}",
      })
      .execute();
    const branch = uuidv7();
    await admin
      .insertInto("branches")
      .values({ id: branch, organization_id: realOrg, name: "CN", address: null, phone: null })
      .execute();
    const realOwner = await createUser(admin, "gate-real-owner");
    await addMember(admin, realOrg, realOwner, [{ role: "owner" }]);
    const setReal = (on: boolean) =>
      sql`select platform_set_data_controls(${realOrg}::uuid, ${on}, false, false, ${"Kiểm thử gate (GIẢ LẬP)"}, null)`.execute(
        platform,
      );
    await setReal(true);
    const sid = uuidv7();
    await admin
      .insertInto("students")
      .values({
        id: sid,
        organization_id: realOrg,
        student_code: `HS${sid.slice(-8)}`,
        full_name: "Trẻ kiểm thử (GIẢ LẬP)",
        name_search: "tre kiem thu (gia lap)",
        birth_month: "2021-01-01",
        current_branch_id: branch,
        pseudonym_label: Array.from(
          { length: 10 },
          () => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[Math.floor(Math.random() * 32)],
        ).join(""),
        is_synthetic: false,
        created_by: realOwner,
      })
      .execute();
    const rel = await insertGuardianRelationship(admin, realOrg, sid, realOwner);
    const f = await insertFormVersion(admin, realOrg, realOwner);
    await insertConsent(admin, realOrg, sid, rel, f, realOwner, {
      M5_AI_PROCESSING: "granted",
      M1_EDUCATION_RECORD: "granted",
    });
    const ctx = tctx(realOrg, realOwner, "owner");

    expect((await checkProcessing(appUser, ctx, sid, "M5_AI_PROCESSING")).allowed).toBe(true);
    await setReal(false);
    expect(await checkProcessing(appUser, ctx, sid, "M5_AI_PROCESSING")).toEqual({
      allowed: false,
      reason: "real_data_locked",
    });
    expect((await checkProcessing(appUser, ctx, sid, "M1_EDUCATION_RECORD")).allowed).toBe(true); // M5 only
    await expect(assertProcessing(appUser, ctx, sid, "M5_AI_PROCESSING")).rejects.toMatchObject({
      status: 409,
      code: "real_data_locked",
    });
  });

  it("a synthetic child with M5 granted is allowed (FR-017a only locks non-synthetic children)", async () => {
    const c = await child("M5 synthetic");
    await c.rec(c.a, { M5_AI_PROCESSING: "granted" });
    expect((await getDataControls(appUser, owner())).realDataEnabled).toBe(false);
    expect((await checkProcessing(appUser, owner(), c.sid, "M5_AI_PROCESSING")).allowed).toBe(true);
  });
});

describe("fail closed (FR-017: unknown → deny)", () => {
  it("no registered ConsentSubjectDirectory → unknown", async () => {
    resetConsentSubjectDirectory();
    expect(await checkProcessing(appUser, owner(), w.studentId, "M1_EDUCATION_RECORD")).toEqual({
      allowed: false,
      reason: "unknown",
    });
  });

  it("directory throwing, invalid purpose, malformed id → unknown", async () => {
    resetConsentSubjectDirectory();
    registerConsentSubjectDirectory({
      ...rlsConsentDirectory,
      studentExistsInScope: async () => {
        throw new Error("boom");
      },
    });
    expect((await checkProcessing(appUser, owner(), w.studentId, "M1_EDUCATION_RECORD")).allowed).toBe(false);
    resetConsentSubjectDirectory();
    registerConsentSubjectDirectory(rlsConsentDirectory);
    expect(await checkProcessing(appUser, owner(), w.studentId, "M9_X" as PurposeCode)).toEqual({
      allowed: false,
      reason: "unknown",
    });
    expect(await checkProcessing(appUser, owner(), "not-a-uuid", "M1_EDUCATION_RECORD")).toEqual({
      allowed: false,
      reason: "unknown",
    });
  });

  it("database unreachable / wrong credentials → unknown (no throw)", async () => {
    const broken = new Kysely<DB>({
      dialect: new PostgresDialect({
        pool: new pg.Pool({ ...poolConfig("app_user"), password: "wrong-password" }),
      }),
    });
    expect(await checkProcessing(broken, owner(), w.studentId, "M1_EDUCATION_RECORD")).toEqual({
      allowed: false,
      reason: "unknown",
    });
    await broken.destroy();
  });

  it("missing role, unassigned teacher, other organization's context, forged role → unknown", async () => {
    const other = await createOrg(admin, "ConsentGateOther");
    for (const ctx of [
      tctx(org.orgId, org.ownerUserId, null),
      tctx(org.orgId, staff.unassignedTeacherUserId, "teacher"),
      tctx(other.orgId, other.ownerUserId, "owner"),
      tctx(org.orgId, org.teacherAUserId, "owner"),
    ])
      expect(
        await checkProcessing(appUser, ctx, w.studentId, "M1_EDUCATION_RECORD"),
        `${ctx.userId}/${ctx.activeRole}`,
      ).toEqual({ allowed: false, reason: "unknown" });
  });
});

describe("assertProcessing and audit", () => {
  it("throws 409 consent_required with purpose + reason only and audits consent.gate.denied", async () => {
    const c = await child("Gate assert");
    const err = await assertProcessing(appUser, owner(), c.sid, "M2_HEALTH_RECORD").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConsentRequiredError);
    expect(err).toMatchObject({
      status: 409,
      code: "consent_required",
      purpose: "M2_HEALTH_RECORD",
      reason: "consent_missing",
    });
    const audit = await admin
      .selectFrom("audit_events")
      .select(["action", "outcome", "reason", "target_type"])
      .where("target_id", "=", c.sid)
      .execute();
    expect(audit).toEqual([
      {
        action: "consent.gate.denied",
        outcome: "denied",
        reason: "M2_HEALTH_RECORD:consent_missing",
        target_type: "student",
      },
    ]);
    await expect(assertProcessing(appUser, owner(), w.studentId, "M1_EDUCATION_RECORD")).resolves.toEqual({
      formVersionId: w.formVersionId,
    });
  });
});

describe("openConsentCheckpoint (FR-017b)", () => {
  it("re-reads the state at every checkpoint: a withdrawal during the job stops it at the next check", async () => {
    const c = await child("Gate job");
    await c.rec(c.a, { M1_EDUCATION_RECORD: "granted", M3_CHILD_PHOTO: "granted" }, 30);
    const cp = await openConsentCheckpoint(appUser, owner(), c.sid, [
      "M1_EDUCATION_RECORD",
      "M3_CHILD_PHOTO",
    ]);
    await expect(cp.assertStillAllowed()).resolves.toBeUndefined();
    await c.rec(c.a, { M3_CHILD_PHOTO: "withdrawn" }, 0);
    const err = await cp.assertStillAllowed().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConsentWithdrawnDuringJobError);
    expect(err).toMatchObject({ purpose: "M3_CHILD_PHOTO", reason: "consent_withdrawn" });
    const audit = await admin
      .selectFrom("audit_events")
      .select("reason")
      .where("target_id", "=", c.sid)
      .execute();
    expect(audit.map((a) => a.reason)).toEqual(["M3_CHILD_PHOTO:consent_withdrawn:job"]);
  });

  it("throws immediately when the gate already denies at job start (a queued job never runs)", async () => {
    const c = await child("Gate job denied");
    await expect(
      openConsentCheckpoint(appUser, owner(), c.sid, ["M1_EDUCATION_RECORD"]),
    ).rejects.toBeInstanceOf(ConsentWithdrawnDuringJobError);
    await expect(openConsentCheckpoint(appUser, owner(), c.sid, [])).rejects.toBeInstanceOf(
      ConsentWithdrawnDuringJobError,
    );
  });
});

describe("getConsentStates and getDataControls", () => {
  it("owner reads every purpose; a teacher (consent.read_state —) gets 404", async () => {
    const s = await getConsentStates(appUser, owner(), w.studentId);
    expect(s.M1_EDUCATION_RECORD).toEqual({ state: "granted", formVersionId: w.formVersionId });
    expect(s.M5_AI_PROCESSING).toEqual({ state: "none" });
    await expect(
      getConsentStates(appUser, tctx(org.orgId, org.teacherAUserId, "teacher"), w.studentId),
    ).rejects.toMatchObject({
      status: 404,
    });
  });

  it("an organization without an org_data_controls row has every lock closed", async () => {
    const fresh = await createOrg(admin, "ConsentGateNoControls");
    expect(await getDataControls(appUser, tctx(fresh.orgId, fresh.ownerUserId, "owner"))).toEqual({
      realDataEnabled: false,
      guardianV2Enabled: false,
      bulkVerificationEnabled: false,
    });
  });
});

describe("no path to an AI service (FR-017a)", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : p.endsWith(".ts") ? [p] : [];
    });
  it("consent and students/access code contain no network client or AI SDK", () => {
    const root = new URL("../../../src/modules/", import.meta.url).pathname;
    const sources = [...files(join(root, "consent")), ...files(join(root, "students/access"))];
    expect(sources.length).toBeGreaterThan(3);
    for (const f of sources) {
      const text = readFileSync(f, "utf8");
      expect(text, f).not.toMatch(
        /\bfetch\(|node:https?|from "(axios|undici|openai|@anthropic-ai\/[^"]+|@google\/[^"]+)"|https?:\/\//,
      );
    }
  });
});
