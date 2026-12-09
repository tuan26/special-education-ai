import * as contracts from "@sea/contracts";
import { readFileSync } from "node:fs";
import { PassThrough } from "node:stream";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { NOTIFICATION_TEMPLATES } from "../../src/modules/platform/index.ts";
import { TENANT_ROUTES } from "../../src/modules/tenancy/index.ts";
import { isRoute002 } from "../../src/tenant-routes.ts";
import { dbAs } from "../support/db.ts";
import { createStudentWorld, type StudentWorld } from "../support/students-fixtures.ts";
import { us1World, type Us1World } from "../support/us1.ts";

// T158 (FR-072): child data never travels in a URL or a notification.
// - Contracts: no list/query schema accepts a child-identifying parameter (search is POST /students/search).
// - Route matrix: every Feature 002 GET route called WITH child data in the query string neither echoes it nor logs it
//   (the logger records the route template only).
// - Notifications: fixed text per kind, no placeholders, no reference other than an opaque UUID.
// Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
const logs: string[] = [];
let w: Us1World;
let world: StudentWorld;

const PII_KEY =
  /^(q|query|search|term|name|full_?name|preferred_?name|child(_?name)?|student_?name|guardian(_?name)?|dob|date_?of_?birth|birth.*|phone.*|email|address|note|content|file_?name|diagnosis)$/i;

const MARK = "DAUVETURLTRE";
const PII_QUERY = `fullName=${encodeURIComponent(`Trần Thị ${MARK} (GIẢ LẬP)`)}&dateOfBirth=2019-11-23&phone=0987650199&q=${MARK}`;

beforeAll(async () => {
  const sink = new PassThrough();
  sink.on("data", (c: Buffer) => logs.push(c.toString("utf8")));
  w = await us1World(admin, appDb, "UrlPii", { logDestination: sink });
  world = await createStudentWorld(admin, w.org, w.staff);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("query-string contracts (FR-072)", () => {
  const querySchemas = Object.entries(contracts).filter(
    ([name, v]) => /Query$/.test(name) && v instanceof z.ZodObject,
  ) as [string, z.ZodObject][];

  it("finds the query schemas of the student, consent and import surfaces", () => {
    expect(querySchemas.map(([n]) => n)).toEqual(
      expect.arrayContaining(["TimelineQuery", "ProfileItemsQuery", "DataRequestQuery", "ImportRowsQuery"]),
    );
  });
  it("no query schema accepts a child-identifying parameter", () => {
    for (const [name, schema] of querySchemas)
      for (const key of Object.keys(schema.shape)) expect(PII_KEY.test(key), `${name}.${key}`).toBe(false);
  });
  it("name search is a POST body, never a GET query", () => {
    expect(contracts.StudentSearchRequest.shape).toHaveProperty("q");
    const api = readFileSync(new URL("../../../../packages/contracts/openapi.json", import.meta.url), "utf8");
    const spec = JSON.parse(api) as {
      paths: Record<string, Record<string, { parameters?: { in: string; name: string }[] }>>;
    };
    const offenders: string[] = [];
    for (const [path, ops] of Object.entries(spec.paths))
      for (const [method, op] of Object.entries(ops))
        for (const p of op.parameters ?? [])
          if (p.in === "query" && PII_KEY.test(p.name))
            offenders.push(`${method.toUpperCase()} ${path}?${p.name}`);
    // 001's audit filter and platform search are outside 002 (no child data); everything else must be clean.
    expect(
      offenders.filter((o) =>
        /\/(students|student-|guardian|imports|consent|data-requests|external|profile|exports|me\/)/.test(o),
      ),
    ).toEqual([]);
  });
});

describe("route matrix with child data in the query string (FR-072)", () => {
  const idFor = (resource: string | null): string => {
    const map: Record<string, string> = {
      student: world.studentId,
      external_assessment: world.assessmentId,
      document: world.s3DocumentId,
      file: world.fileS1Id,
      relationship: world.relationshipId,
      guardian_link: world.linkId,
      data_request: world.dsrId,
      // The fixture batch has no stored source blob (admin insert), so reading its sheets fails for reasons
      // unrelated to this test; import routes are checked with an unknown id (404 path, still logged).
    };
    return (resource && map[resource]) ?? "01900000-0000-7000-8000-000000000000";
  };
  const getRoutes = () =>
    [...new Map(TENANT_ROUTES.map((r) => [`${r.method} ${r.url}`, r])).values()].filter(
      (r) => r.method === "GET" && isRoute002(r.url),
    );

  it("every 002 GET route: no 5xx, no echo of the query string, nothing logged", async () => {
    const owner = await w.as("owner");
    await owner.get("/api/v1/session");
    const routes = getRoutes();
    expect(routes.length).toBeGreaterThan(25);
    for (const r of routes) {
      const url = `${r.url.replace(/:id/, idFor(r.resource)).replace(/:[a-zA-Z]+/g, "1")}?${PII_QUERY}`;
      const res = await owner.get(url);
      expect(res.statusCode, `${url} → ${res.statusCode}`).toBeLessThan(500);
      expect(res.body.includes(MARK), `${r.url} echoes the query string`).toBe(false);
      expect(res.body.includes("0987650199"), `${r.url} echoes the phone`).toBe(false);
    }
    const all = logs.join("\n");
    expect(all.length).toBeGreaterThan(0);
    expect(all).not.toContain(MARK);
    expect(all).not.toContain("0987650199");
    expect(all).not.toContain("2019-11-23");
    expect(all).not.toMatch(/"url":"[^"]*\?/); // only the route template is logged, never a full URL
  });
});

describe("notification templates (FR-030, FR-072)", () => {
  it("every in-app notification is fixed text without placeholders", () => {
    for (const [kind, t] of Object.entries(NOTIFICATION_TEMPLATES)) {
      for (const text of [t.title, t.body]) {
        expect(text, kind).not.toMatch(/\{|\}|%s|\$\{|<|>/);
        expect(text.length, kind).toBeGreaterThan(5);
      }
    }
  });
  it("e-mail templates take no child parameter", () => {
    const src = readFileSync(new URL("../../src/modules/platform/email/email.ts", import.meta.url), "utf8");
    const params = [...src.matchAll(/\(p: \{([^}]*)\}\)/g)].flatMap((m) =>
      m[1]!
        .split(";")
        .map((f) => f.split(":")[0]!.trim())
        .filter(Boolean),
    );
    expect(params.length).toBeGreaterThan(3);
    for (const p of params) expect(/child|student|guardian|birth|dob|diagnos/i.test(p), p).toBe(false);
  });
  it("the notification list a user reads carries only template text and an opaque reference", async () => {
    await admin
      .insertInto("in_app_notifications")
      .values({
        id: "01900000-0000-7000-8000-0000000000a1",
        organization_id: w.org.orgId,
        user_id: w.org.ownerUserId,
        kind: "export.ready",
        ref_type: "export",
        ref_id: world.studentId,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
    const owner = await w.as("owner");
    const res = await owner.get("/api/v1/me/notifications");
    expect(res.statusCode, res.body).toBe(200);
    const items = res.json().items as Record<string, unknown>[];
    expect(items.length).toBeGreaterThan(0);
    const names = await admin
      .selectFrom("students")
      .select("full_name")
      .where("organization_id", "=", w.org.orgId)
      .execute();
    for (const n of names) expect(res.body).not.toContain(n.full_name);
    for (const i of items)
      expect(Object.keys(i).sort()).toEqual([
        "body",
        "createdAt",
        "id",
        "kind",
        "readAt",
        "refId",
        "refType",
        "title",
      ]);
  });
});
