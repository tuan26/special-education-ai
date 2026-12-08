import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../support/db.ts";
import { us1World, type Us1World } from "../support/us1.ts";
import { apiChildWithGuardian, verification } from "../support/us3.ts";

// T197 (FR-011a, FR-074, Hiến chương II): the relationship history exposes only the change type, the actor's display
// name and the time — never the guardian's or child's data, a restriction note, a reason code, a verification method
// or evidence type, nor raw audit snapshots. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;

beforeAll(async () => {
  w = await us1World(admin, appDb, "LichSuKhongGiaTri");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("relationship history without values", () => {
  it("carries no value, note, reason, method, evidence or id of another object", async () => {
    const { sid, rid } = await apiChildWithGuardian(w, "Bí Mật Lịch Sử");
    const m = await w.as("managerA");
    await m.post(`/api/v1/guardian-relationships/${rid}/verify`, verification);
    const rel = (await m.get(`/api/v1/students/${sid}/guardians`)).json()[0] as {
      version: number;
      guardian: { id: string; phone: string };
    };
    await m.patch(`/api/v1/guardian-relationships/${rid}`, {
      relationType: "legal_guardian",
      version: rel.version,
    });
    await m.post(`/api/v1/guardian-relationships/${rid}/restrict`, {
      reasonCode: "court_order",
      note: "Ghi Chú Tuyệt Mật Kappa",
    });
    const res = await m.get(`/api/v1/guardian-relationships/${rid}/history`);
    expect(res.statusCode, res.body).toBe(200);
    for (const forbidden of [
      "GIẢ LẬP",
      "Bí Mật",
      "Kappa",
      "court_order",
      "legal_guardian",
      "mother",
      "V1_IN_PERSON_ORIGINALS",
      "birth_certificate",
      rel.guardian.phone,
      rel.guardian.id,
      sid,
      rid,
      "before",
      "after",
    ])
      expect(res.body, forbidden).not.toContain(forbidden);
  });
});
