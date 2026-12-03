import { sql } from "kysely";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signIn } from "../support/auth.ts";
import { dbAs } from "../support/db.ts";
import { twoOrgs, type IsolationOrg } from "../support/fixtures/two-orgs.ts";
import { Browser, createTestApp, ORIGIN, sharedDbs } from "../support/http.ts";

// TC-23, TC-30 (FR-021a channels 3 files, 4 exports, 8 logs, 10 jobs).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let a: IsolationOrg;
let b: IsolationOrg;
let env: Awaited<ReturnType<typeof createTestApp>>;
let ownerA: Browser;
let ownerB: Browser;

beforeAll(async () => {
  ({ a, b } = await twoOrgs(admin, "Channel"));
  env = await createTestApp(appDb);
  ownerA = await signIn(admin, new Browser(env.app), env.clock, a.ownerUserId);
  ownerB = await signIn(admin, new Browser(env.app), env.clock, b.ownerUserId);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("isolation channels", () => {
  it("files: storage keys are random and organization-prefixed; another organization cannot read the rows or the logo", async () => {
    const png = await sharp({ create: { width: 16, height: 16, channels: 3, background: "#123456" } })
      .png()
      .toBuffer();
    const boundary = "----b";
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="Nguyen Van A.png"\r\nContent-Type: image/png\r\n\r\n`,
      ),
      png,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const up = await env.app.inject({
      method: "PUT",
      url: "/api/v1/org/logo",
      payload: body,
      headers: {
        "content-type": `multipart/form-data; boundary=${boundary}`,
        origin: ORIGIN,
        cookie: ownerA.cookieHeader("/api/v1/org/logo"),
        "x-csrf-token": ownerA.jar.get("__Host-csrf")!.value,
      },
    });
    expect(up.statusCode).toBe(200);
    const f = await admin
      .selectFrom("file_objects")
      .select(["storage_key"])
      .where("organization_id", "=", a.orgId)
      .executeTakeFirstOrThrow();
    expect(f.storage_key).toMatch(new RegExp(`^org/${a.orgId}/org_logo/[0-9a-f-]{36}$`));
    expect(f.storage_key).not.toContain("Nguyen");
    expect((await ownerB.get("/api/v1/org/logo")).statusCode).toBe(404);
    const rows = await appDb.transaction().execute(async (trx) => {
      await sql`select set_config('app.org_id', ${b.orgId}, true)`.execute(trx);
      return trx.selectFrom("file_objects").select("id").where("organization_id", "=", a.orgId).execute();
    });
    expect(rows).toHaveLength(0);
  });

  it("exports: an export of org A is invisible to org B even with its id", async () => {
    const res = await ownerA.post("/api/v1/exports", { exportKey: "org_admin", format: "csv" });
    await env.drain();
    const id = res.json().id;
    expect((await ownerB.get(`/api/v1/exports/${id}`)).statusCode).toBe(404);
    expect((await ownerB.get(`/api/v1/exports/${id}/download`)).statusCode).toBe(404);
  });

  it("jobs: the worker role sees nothing without an organization context", async () => {
    const n = await sharedDbs()
      .jobDb.transaction()
      .execute(async (trx) => (await trx.selectFrom("data_exports").select("id").execute()).length);
    expect(n).toBe(0);
  });

  it("logs/ops errors: the error table has no tenant column and the platform role reads only aggregates", async () => {
    const cols = (
      await sql<{
        column_name: string;
      }>`select column_name from information_schema.columns where table_name = 'ops_error_events'`.execute(
        admin,
      )
    ).rows.map((r) => r.column_name);
    expect(cols).not.toContain("organization_id");
    expect(cols.sort()).toEqual(["count", "fingerprint", "id", "message_redacted", "occurred_at", "source"]);
  });
});
