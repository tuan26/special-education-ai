import { DataControlsView } from "@sea/contracts";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../../src/db/context.ts";
import { consentPlatformRoutes } from "../../../src/modules/consent/index.ts";
import { assertVerificationAllowed } from "../../../src/modules/students/guardians/verification.ts";
import type { ServiceDeps } from "../../../src/shared/deps.ts";
import { createPlatformAdmin, enrolMfa, PASSWORD } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { Browser, sharedDbs } from "../../support/http.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";
import { apiChildWithGuardian, verification } from "../../support/us3.ts";

// T073 (FR-027b, FR-069): platform data controls — only the platform administrator changes them (platform context,
// MFA, recent re-authentication, reason, typed confirmation, audit); `app_user` cannot write them; V2 verification
// is refused with 422 method_locked while locked, allowed once unlocked; bulk verification is locked by default.
// consentPlatformRoutes is registered here exactly as the composition root must register it (next to platformRoutes).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let qt: Browser;

beforeAll(async () => {
  w = await us1World(admin, appDb, "KhoaNenTang");
  consentPlatformRoutes(w.env.app, {
    db: appDb,
    platformDb: sharedDbs().platformDb,
    clock: w.env.clock,
  } as unknown as ServiceDeps);
  const p = await createPlatformAdmin(admin, "qtkhoa");
  qt = new Browser(w.env.app);
  await qt.login(p.email, PASSWORD);
  await enrolMfa(qt, w.env.clock);
  expect((await qt.post("/api/v1/session/context", { platform: true })).statusCode).toBe(200);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const url = () => `/api/v1/platform/organizations/${w.org.orgId}/data-controls`;
const change = (over: Record<string, unknown>) => ({
  reason: "Mở thử nghiệm theo quyết định founder (GIẢ LẬP)",
  confirmText: "XÁC NHẬN",
  ...over,
});

describe("platform data controls", () => {
  it("default: everything locked (missing row = locked)", async () => {
    const res = await qt.get(url());
    expect(res.statusCode, res.body).toBe(200);
    expect(DataControlsView.parse(res.json())).toMatchObject({
      realDataEnabled: false,
      guardianV2Enabled: false,
      bulkVerificationEnabled: false,
    });
  });

  it("V2 verification is refused while locked (422 method_locked)", async () => {
    const { rid } = await apiChildWithGuardian(w, "V2 Đang Khóa");
    const m = await w.as("managerA");
    const res = await m.post(`/api/v1/guardian-relationships/${rid}/verify`, {
      ...verification,
      method: "V2_PRIOR_ENROLLMENT_RECORDS",
    });
    expect(res.statusCode, res.body).toBe(422);
    expect(res.json().code).toBe("method_locked");
    const v1 = await m.post(`/api/v1/guardian-relationships/${rid}/verify`, verification);
    expect(v1.statusCode, v1.body).toBe(200);
  });

  it("a reason and the typed confirmation are mandatory", async () => {
    expect((await qt.put(url(), change({ confirmText: "ok", guardianV2Enabled: true }))).statusCode).toBe(
      400,
    );
    expect((await qt.put(url(), change({ reason: "", guardianV2Enabled: true }))).statusCode).toBe(400);
    expect(DataControlsView.parse((await qt.get(url())).json()).guardianV2Enabled).toBe(false);
  });

  it("tenant users (even the owner) cannot reach the platform endpoint", async () => {
    const owner = await w.as("owner");
    expect((await owner.get(url())).statusCode).toBe(403);
    expect((await owner.put(url(), change({ guardianV2Enabled: true }))).statusCode).toBe(403);
  });

  it("app_user cannot write org_data_controls nor call platform_set_data_controls", async () => {
    await expect(
      withDbContext(
        appDb,
        { organizationId: w.org.orgId, userId: w.org.ownerUserId, activeRole: "owner" },
        (trx) =>
          sql`insert into org_data_controls (organization_id, guardian_v2_enabled, reason)
            values (${w.org.orgId}::uuid, true, 'tự mở')
            on conflict (organization_id) do update set guardian_v2_enabled = true`.execute(trx),
      ),
    ).rejects.toThrow(/permission denied|row-level security/);
    await expect(
      withDbContext(
        appDb,
        { organizationId: w.org.orgId, userId: w.org.ownerUserId, activeRole: "owner" },
        (trx) =>
          sql`select platform_set_data_controls(${w.org.orgId}::uuid, true, true, true, 'x', null)`.execute(
            trx,
          ),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("platform administrator unlocks V2 (audited); V2 verification is then accepted", async () => {
    const res = await qt.put(url(), change({ guardianV2Enabled: true }));
    expect(res.statusCode, res.body).toBe(200);
    expect(DataControlsView.parse(res.json())).toMatchObject({
      guardianV2Enabled: true,
      realDataEnabled: false,
      bulkVerificationEnabled: false,
    });
    const audit = await auditRows(admin, w.org.orgId, "platform.data_controls.changed", w.org.orgId);
    expect(audit).toHaveLength(1);
    expect(audit[0]!.actor_type).toBe("platform_admin");
    const { rid } = await apiChildWithGuardian(w, "V2 Đã Mở");
    const v2 = await (
      await w.as("managerA")
    ).post(`/api/v1/guardian-relationships/${rid}/verify`, {
      ...verification,
      method: "V2_PRIOR_ENROLLMENT_RECORDS",
    });
    expect(v2.statusCode, v2.body).toBe(200);
    // Each relationship still keeps its own verifier, method and evidence types.
    const rel = await admin
      .selectFrom("guardian_relationships")
      .select(["verified_by", "verification_method", "evidence_types"])
      .where("id", "=", rid)
      .executeTakeFirstOrThrow();
    expect(rel).toMatchObject({
      verified_by: w.org.managerAUserId,
      verification_method: "V2_PRIOR_ENROLLMENT_RECORDS",
    });
    await qt.put(url(), change({ guardianV2Enabled: false }));
  });

  it("a stale sign-in (> 15 min) must re-authenticate before changing a control", async () => {
    w.env.clock.advance(16 * 60_000);
    const res = await qt.put(url(), change({ realDataEnabled: true }));
    expect(res.statusCode).toBeGreaterThanOrEqual(401);
    expect(res.statusCode).toBeLessThan(404);
    expect(DataControlsView.parse((await qt.get(url())).json()).realDataEnabled).toBe(false);
  });

  it("bulk verification is locked unless enabled (rule used by every verification path)", () => {
    const locked = { guardianV2Enabled: false, bulkVerificationEnabled: false };
    expect(() => assertVerificationAllowed(locked, "V1_IN_PERSON_ORIGINALS", 1)).not.toThrow();
    expect(() => assertVerificationAllowed(locked, "V1_IN_PERSON_ORIGINALS", 2)).toThrow(/khóa/);
    expect(() => assertVerificationAllowed(locked, "V2_PRIOR_ENROLLMENT_RECORDS", 1)).toThrow(/khóa/);
    expect(() =>
      assertVerificationAllowed(
        { guardianV2Enabled: true, bulkVerificationEnabled: true },
        "V2_PRIOR_ENROLLMENT_RECORDS",
        3,
      ),
    ).not.toThrow();
  });
});
