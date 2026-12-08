import { GuardianLookupResponse } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../support/db.ts";
import { us1World, type Us1World } from "../support/us1.ts";
import { apiChildWithGuardian } from "../support/us3.ts";

// T197 (FR-011, FR-011a, Hiến chương VI): the guardian search and the relationship history never cross organizations.
// Another organization's relationship → 404; its guardians are not found by name or phone and do not even count as
// "đã có trong tổ chức". Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let a: Us1World;
let b: Us1World;

beforeAll(async () => {
  a = await us1World(admin, appDb, "TabGiamHoToChucA");
  b = await us1World(admin, appDb, "TabGiamHoToChucB");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("guardian tab across organizations", () => {
  it("history of another organization's relationship → 404; lookups find nothing", async () => {
    const { sid, rid } = await apiChildWithGuardian(b, "Khác Tổ Chức");
    const ownerB = await b.as("owner");
    const g = (
      (await ownerB.get(`/api/v1/students/${sid}/guardians`)).json() as {
        guardian: { fullName: string; phone: string };
      }[]
    )[0]!.guardian;
    const ownerA = await a.as("owner");
    const h = await ownerA.get(`/api/v1/guardian-relationships/${rid}/history`);
    expect(h.statusCode, h.body).toBe(404);
    for (const body of [{ name: g.fullName }, { phone: g.phone }]) {
      const res = await ownerA.post("/api/v1/guardians/lookup", body);
      expect(res.statusCode, res.body).toBe(200);
      expect(GuardianLookupResponse.parse(res.json())).toEqual({ inScope: [], existsOutOfScope: false });
    }
    expect((await ownerB.get(`/api/v1/guardian-relationships/${rid}/history`)).statusCode).toBe(200);
  });
});
