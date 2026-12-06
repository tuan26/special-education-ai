import type { Kysely } from "kysely";
import { uuidv7 } from "uuidv7";
import type { DB } from "../../src/db/types.ts";
import { registerImportJobs } from "../../src/modules/imports/index.ts";
import { fakeScanner, registerFileJobs } from "../../src/modules/platform/index.ts";
import { normalizeVietnameseName } from "../../src/modules/students/index.ts";
import { EXISTING_PROFILES } from "../fixtures/imports/build.ts";
import { ORIGIN, TEST_JOB_RING, type Browser } from "./http.ts";
import { us1World, type Us1World } from "./us1.ts";

/**
 * US7 HTTP fixture (Lane D): the US1 world (synthetic organization, every role, real app) plus the real file
 * pipeline (quarantine + fake ClamAV scanner that flags EICAR) and the imports jobs. Branches are renamed to the
 * names used by the synthetic spreadsheets ("Chi nhánh 1" = branch A, "Chi nhánh 2" = branch B).
 */
export interface Us7World extends Us1World {
  /** Runs queued jobs (scan, inspect, validate, apply chunks, undo) until the queue is empty. */
  drain(): Promise<void>;
}

export async function us7World(
  admin: Kysely<DB>,
  appDb: Kysely<DB>,
  label: string,
  opts: { logDestination?: NodeJS.WritableStream } = {},
): Promise<Us7World> {
  const w = await us1World(admin, appDb, label, opts);
  await admin.updateTable("branches").set({ name: "Chi nhánh 1" }).where("id", "=", w.org.branchA).execute();
  await admin.updateTable("branches").set({ name: "Chi nhánh 2" }).where("id", "=", w.org.branchB).execute();
  const now = () => w.env.clock.now();
  registerFileJobs({
    storage: w.env.storage,
    scanner: fakeScanner(),
    queue: w.env.queue,
    ring: TEST_JOB_RING,
    appEnv: "test",
    now,
  });
  registerImportJobs({ db: appDb, storage: w.env.storage, queue: w.env.queue, ring: TEST_JOB_RING, now });
  return {
    ...w,
    async drain() {
      for (let i = 0; i < 200 && w.env.queue.sent.length; i++) {
        const out = await w.env.drain();
        for (const o of out) if (o.status !== "done") throw new Error(`job rejected: ${JSON.stringify(o)}`);
      }
    },
  };
}

export function multipart(filename: string, data: Buffer, contentType = "application/octet-stream") {
  const boundary = "----seaImportBoundary";
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
    ),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { body, type: `multipart/form-data; boundary=${boundary}` };
}

/** Multipart upload through the real app with the browser's cookies and CSRF token. */
export async function upload(w: Us1World, b: Browser, url: string, filename: string, data: Buffer) {
  const m = multipart(filename, data);
  return w.env.app.inject({
    method: "POST",
    url,
    payload: m.body,
    headers: {
      "content-type": m.type,
      origin: ORIGIN,
      cookie: b.cookieHeader(url),
      "x-csrf-token": b.jar.get("__Host-csrf")!.value,
    },
    remoteAddress: b.ip,
  });
}

/** Inserts the 6 EXISTING_PROFILES children (with their guardian phone) in branch A, admin connection. */
export async function insertExistingProfiles(admin: Kysely<DB>, w: Us1World): Promise<string[]> {
  const ids: string[] = [];
  for (const [i, p] of EXISTING_PROFILES.entries()) {
    const id = uuidv7();
    const nameSearch = normalizeVietnameseName(p.fullName);
    await admin
      .insertInto("students")
      .values({
        id,
        organization_id: w.org.orgId,
        student_code: `HS9${String(i).padStart(4, "0")}`,
        full_name: p.fullName,
        name_search: nameSearch,
        birth_month: `${p.dateOfBirth.slice(0, 7)}-01`,
        current_branch_id: w.org.branchA,
        is_synthetic: true,
        created_by: w.org.ownerUserId,
      })
      .execute();
    await admin
      .insertInto("student_details")
      .values({
        student_id: id,
        organization_id: w.org.orgId,
        date_of_birth: p.dateOfBirth,
        updated_by: w.org.ownerUserId,
      })
      .execute();
    await admin
      .insertInto("enrollments")
      .values({
        id: uuidv7(),
        organization_id: w.org.orgId,
        student_id: id,
        branch_id: w.org.branchA,
        status: "intake",
        starts_on: "2025-01-01",
        created_by: w.org.ownerUserId,
      })
      .execute();
    ids.push(id);
  }
  return ids;
}

/** Uploads, waits for inspection, confirms the suggested mapping (with a source for S2 columns) and validates. */
export async function uploadAndValidate(
  w: Us7World,
  b: Browser,
  file: { fileName: string; buffer: Buffer },
  opts: { dateFormat?: string } = {},
): Promise<{ batchId: string }> {
  const up = await upload(w, b, "/api/v1/imports", file.fileName, file.buffer);
  if (up.statusCode !== 201) throw new Error(`upload ${up.statusCode} ${up.body}`);
  const { batchId } = up.json() as { batchId: string };
  await w.drain();
  const s = await b.get(`/api/v1/imports/${batchId}/mapping-suggestion`);
  if (s.statusCode !== 200) throw new Error(`suggestion ${s.statusCode} ${s.body}`);
  const columns = (s.json() as { columns: { index: number; field: string | null }[] }).columns;
  const m = await b.post(`/api/v1/imports/${batchId}/mapping`, {
    mapping: columns.map((c) => ({ index: c.index, field: c.field })),
    dateFormat: opts.dateFormat ?? "dmy",
    s2SourceCodes: {
      "profile.interest": "N4_PARENT_REPORTED",
      "profile.strength": "N4_PARENT_REPORTED",
      "profile.supportNeed": "N4_PARENT_REPORTED",
    },
  });
  if (m.statusCode !== 202) throw new Error(`mapping ${m.statusCode} ${m.body}`);
  await w.drain();
  return { batchId };
}

export async function allRows(b: Browser, batchId: string) {
  const out: Record<string, unknown>[] = [];
  let cursor: string | null = null;
  do {
    const r = await b.get(`/api/v1/imports/${batchId}/rows?limit=200${cursor ? `&cursor=${cursor}` : ""}`);
    if (r.statusCode !== 200) throw new Error(`rows ${r.statusCode} ${r.body}`);
    const page = r.json() as { items: Record<string, unknown>[]; nextCursor: string | null };
    out.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return out as {
    rowNumber: number;
    status: string;
    cells: Record<string, string> | null;
    issues: {
      column: number | null;
      code: string;
      severity: string;
      messageVi: string;
      columnHeader: string | null;
    }[];
    rejectedFields: { column: number; field: string; reason: string }[];
    duplicateCandidates: { kind: string; studentId?: string; inScope: boolean; rowNumber?: number }[];
    decision: string | null;
    result: string | null;
  }[];
}
