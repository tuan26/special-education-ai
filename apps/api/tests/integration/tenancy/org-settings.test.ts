import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  assertModuleEnabled,
  registerModule,
  requireTenantContext,
} from "../../../src/modules/tenancy/index.ts";
import { createPlatformAdmin, enrolMfa, PASSWORD, signIn } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg, type OrgFixture } from "../../support/fixtures.ts";
import { Browser, createTestApp, ORIGIN } from "../../support/http.ts";

// TC-16 (FR-002), TC-37 (FR-003), TC-53 (FR-031a).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
let env: Awaited<ReturnType<typeof createTestApp>>;
let owner: Browser;

beforeAll(async () => {
  org = await createOrg(admin, "Settings");
  registerModule("demo_feature");
  env = await createTestApp(appDb);
  env.app.register(async (r) => {
    r.addHook("preHandler", requireTenantContext({ db: appDb, clock: env.clock }));
    r.get("/api/v1/_test/demo", async (req) => {
      await assertModuleEnabled({ db: appDb }, req.tenant!, "demo_feature");
      return { ok: true };
    });
  });
  owner = await signIn(admin, new Browser(env.app), env.clock, org.ownerUserId);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

function multipart(filename: string, contentType: string, data: Buffer) {
  const boundary = "----seaTestBoundary";
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
    ),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { body, type: `multipart/form-data; boundary=${boundary}` };
}

async function upload(filename: string, contentType: string, data: Buffer) {
  const m = multipart(filename, contentType, data);
  return env.app.inject({
    method: "PUT",
    url: "/api/v1/org/logo",
    payload: m.body,
    headers: {
      "content-type": m.type,
      origin: ORIGIN,
      cookie: owner.cookieHeader("/api/v1/org/logo"),
      "x-csrf-token": owner.jar.get("__Host-csrf")!.value,
    },
  });
}

describe("organization info (TC-16)", () => {
  it("owner updates with optimistic locking; audit keeps before/after; others cannot", async () => {
    const o = (await owner.get("/api/v1/org")).json();
    expect(o).toMatchObject({ singleOwnerWarning: true, activeOwnerCount: 1 });
    const res = await owner.patch("/api/v1/org", {
      displayName: "Trung tâm Hoa Mai (giả lập)",
      timezone: "Asia/Ho_Chi_Minh",
      version: o.version,
    });
    expect(res.statusCode).toBe(200);
    expect((await owner.patch("/api/v1/org", { displayName: "X", version: o.version })).json().code).toBe(
      "conflict",
    );
    expect(
      (await owner.patch("/api/v1/org", { timezone: "Sao Hỏa/Không có", version: o.version + 1 })).json()
        .errors[0].path,
    ).toBe("timezone");
    const ev = await admin
      .selectFrom("audit_events")
      .select(["before", "after"])
      .where("organization_id", "=", org.orgId)
      .where("action", "=", "org.updated")
      .executeTakeFirstOrThrow();
    expect(ev.after).toMatchObject({ displayName: "Trung tâm Hoa Mai (giả lập)" });
    expect(ev.before).toHaveProperty("displayName");
    const teacher = await signIn(admin, new Browser(env.app), env.clock, org.teacherAUserId);
    expect(
      (await teacher.patch("/api/v1/org", { displayName: "Y", version: o.version + 1 })).statusCode,
    ).toBe(404);
  });
});

describe("modules (TC-37)", () => {
  it("a disabled module is refused by the API (not only hidden); platform admin toggles it; owner only reads", async () => {
    expect((await owner.get("/api/v1/_test/demo")).json().code).toBe("module_disabled");
    expect((await owner.get("/api/v1/org/modules")).json()).toEqual(
      expect.arrayContaining([
        { moduleKey: "core", enabled: true },
        { moduleKey: "demo_feature", enabled: false },
      ]),
    );
    const qt = await createPlatformAdmin(admin, "qtmod");
    const p = new Browser(env.app);
    await p.login(qt.email, PASSWORD);
    await enrolMfa(p, env.clock);
    await p.post("/api/v1/session/context", { platform: true });
    expect(
      (await p.put(`/api/v1/platform/organizations/${org.orgId}/modules/demo_feature`, { enabled: true }))
        .statusCode,
    ).toBe(200);
    expect(
      (await p.put(`/api/v1/platform/organizations/${org.orgId}/modules/core`, { enabled: false }))
        .statusCode,
    ).toBe(404);
    expect((await owner.get("/api/v1/_test/demo")).json()).toEqual({ ok: true });
    expect((await owner.get("/api/v1/session")).json().enabledModules).toContain("demo_feature");
    expect(
      (
        await owner.put(`/api/v1/platform/organizations/${org.orgId}/modules/demo_feature`, {
          enabled: false,
        })
      ).statusCode,
    ).toBe(403);
    await p.put(`/api/v1/platform/organizations/${org.orgId}/modules/demo_feature`, { enabled: false });
    expect((await owner.get("/api/v1/_test/demo")).json().code).toBe("module_disabled");
  });
});

describe("logo upload (TC-53)", () => {
  it("accepts a real PNG and serves it re-encoded to members only", async () => {
    const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#0d6655" } })
      .png()
      .toBuffer();
    expect((await upload("logo.png", "image/png", png)).statusCode).toBe(200);
    const res = await owner.get("/api/v1/org/logo");
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("image/png");
  });

  it("strips metadata (EXIF) by re-encoding", async () => {
    const jpg = await sharp({ create: { width: 32, height: 32, channels: 3, background: "#fff" } })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Copyright: "toa-do-gps-gia-lap" } } })
      .toBuffer();
    expect((await sharp(jpg).metadata()).exif).toBeDefined();
    expect((await upload("anh.jpg", "image/jpeg", jpg)).statusCode).toBe(200);
    const served = (await owner.get("/api/v1/org/logo")).rawPayload;
    expect((await sharp(served).metadata()).exif).toBeUndefined();
    expect(served.toString("latin1")).not.toContain("toa-do-gps-gia-lap");
  });

  it("rejects spoofed types, SVG, archives and oversize files by CONTENT, whatever the name says", async () => {
    const cases: [string, string, Buffer][] = [
      ["logo.png", "image/png", Buffer.from("<?php echo 'x'; ?>")],
      [
        "logo.svg",
        "image/svg+xml",
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      ],
      ["logo.png", "image/png", Buffer.from("504b0304140000000800", "hex")],
      [
        "logo.png",
        "image/png",
        Buffer.concat([
          await sharp({ create: { width: 8, height: 8, channels: 3, background: "#000" } })
            .png()
            .toBuffer(),
          Buffer.alloc(1024 * 1024 + 10),
        ]),
      ],
    ];
    for (const [name, type, data] of cases) {
      const res = await upload(name, type, data);
      expect(res.statusCode, name).toBe(400);
    }
  });
});
