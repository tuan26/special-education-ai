import ExcelJS from "exceljs";
import type { Kysely } from "kysely";
import { PassThrough } from "node:stream";
import { expect } from "vitest";
import type { DB } from "../../src/db/types.ts";
import { normalizeVietnameseName } from "../../src/modules/students/index.ts";
import type { Browser } from "../support/http.ts";
import { createFormVersionApi, verification } from "../support/us3.ts";
import { uploadAndValidate, us7World, type Us7World } from "../support/us7.ts";

/**
 * Feature 002 leak-scan scenario (T157, TC-17, FR-072, FR-076). Every child-identifying or sensitive value below is a
 * synthetic MARKER ("GIẢ LẬP") that passes through the real HTTP app: child name + date of birth, guardian name +
 * phone, profile notes, external-assessment content, an uploaded file name, a rejected S2 import value (FQ-3) and a
 * query string carrying a name. The caller then proves none of them reaches logs, audit, error events,
 * notifications, e-mails, the job queue or the timeline summary.
 */
export const MARK = {
  childName: "Phạm Thị Dấuvết Ánh (GIẢ LẬP)",
  childNameToken: "DAUVETTRE",
  preferredName: "DAUVETBIDANH",
  dateOfBirth: "2019-11-23",
  renamed: "Phạm Dấuvết Đổitên (GIẢ LẬP)",
  guardianName: "Mẹ Dấuvết DAUVETME (GIẢ LẬP)",
  guardianPhoneLocal: "0987650123",
  guardianPhoneE164: "+84987650123",
  interest: "Thích xếp hình DAUVETSOTHICH (GIẢ LẬP)",
  safety: "Dị ứng đậu phộng DAUVETANTOAN (GIẢ LẬP)",
  verbatim: "Kết quả khám DAUVETKETQUA (GIẢ LẬP)",
  recommendation: "Khuyến nghị DAUVETKHUYENNGHI (GIẢ LẬP)",
  facility: "Phòng khám DAUVETCOSO (GIẢ LẬP)",
  fileName: "ket-qua-kham-DAUVETTEP.pdf",
  s2Rejected: "DAUVETS2BITUCHOI",
  importChild: "Bé Nhập DAUVETNHAP (GIẢ LẬP)",
  queryName: "DAUVETQUERY",
  sensitiveNote: "Mở để chuẩn bị họp DAUVETLYDO (GIẢ LẬP)",
} as const;

const PDF = Buffer.from("%PDF-1.4\n% GIA LAP\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

function multipart(fields: Record<string, string>, file: { name: string; data: Buffer; type: string }) {
  const boundary = "----leak002" + Math.random().toString(16).slice(2);
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields))
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`,
    ),
    file.data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  );
  return {
    payload: Buffer.concat(parts),
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  };
}

async function s2Workbook() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Danh sách trẻ");
  ws.addRow(["Họ và tên trẻ", "Ngày sinh", "Chi nhánh", "Ngày bắt đầu học", "Sở thích"]);
  ws.addRow([MARK.importChild, "05/06/2020", "Chi nhánh 1", "01/09/2025", MARK.s2Rejected]);
  return { fileName: "nhap-gia-lap.xlsx", buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
}

export interface Scenario002 {
  w: Us7World;
  logs: string[];
  responses: string[];
  queued: string[];
  studentId: string;
  batchId: string;
}

export async function runScenario002(admin: Kysely<DB>, appDb: Kysely<DB>): Promise<Scenario002> {
  const logs: string[] = [];
  const sink = new PassThrough();
  sink.on("data", (c: Buffer) => logs.push(c.toString("utf8")));
  const w = await us7World(admin, appDb, "RoRi002", { logDestination: sink });
  // Keep a copy of every job payload (the memory queue forgets a job once it has run).
  const queued: string[] = [];
  const send = w.env.queue.send.bind(w.env.queue);
  w.env.queue.send = (name, data, options) => {
    queued.push(JSON.stringify({ name, data }));
    return send(name, data, options);
  };
  const responses: string[] = [];
  const keep = <T extends { statusCode: number; body: string }>(r: T, status?: number) => {
    responses.push(r.body);
    if (status !== undefined) expect(r.statusCode, r.body).toBe(status);
    return r;
  };

  const owner = await w.as("owner");
  const m = await w.as("managerA");
  const sp = await w.as("leadSpecialist");
  const teacher = await w.as("teacherA");
  const form = await createFormVersionApi(owner);

  // 1. Create the child (FR-001) + duplicate warning on a second create with the same name.
  const created = keep(
    await m.post("/api/v1/students", {
      fullName: MARK.childName,
      preferredName: MARK.preferredName,
      dateOfBirth: MARK.dateOfBirth,
      dobPrecision: "day",
      branchId: w.org.branchA,
      startsOn: "2026-12-01",
    }),
    201,
  );
  const studentId = created.json().id as string;
  keep(
    await m.post("/api/v1/students", {
      fullName: MARK.childName,
      dateOfBirth: MARK.dateOfBirth,
      dobPrecision: "day",
      branchId: w.org.branchA,
      startsOn: "2026-12-01",
    }),
  );
  // Search by name (POST body, never a query string).
  keep(await m.post("/api/v1/students/search", { q: MARK.childName }));

  // 2. Guardian + verify-and-consent (M1 + M2) in the intake flow.
  const g = keep(
    await m.post(`/api/v1/students/${studentId}/guardians`, {
      guardian: { fullName: MARK.guardianName, phone: MARK.guardianPhoneLocal },
      relationType: "mother",
      hasConsentAuthority: true,
      mayBeContacted: true,
      isPrimaryContact: true,
    }),
    201,
  );
  const relationshipId = g.json().id as string;
  keep(
    await m.post(`/api/v1/students/${studentId}/intake/verify-and-consent`, {
      relationshipId,
      verification,
      consent: {
        formVersionId: form,
        method: "paper_signed",
        signedOn: "2026-12-02",
        items: [
          { purpose: "M1_EDUCATION_RECORD", decision: "granted" },
          { purpose: "M2_HEALTH_RECORD", decision: "granted" },
        ],
      },
    }),
    201,
  );

  // 3. Assign the lead teacher and the lead specialist; rename the child (PATCH).
  for (const [membershipId, careRole] of [
    [w.staff.teacherAMembershipId, "lead_teacher"],
    [w.staff.leadSpecialistMembershipId, "lead_specialist"],
  ] as const)
    keep(
      await m.post(`/api/v1/students/${studentId}/assignments`, {
        membershipId,
        careRole,
        startsOn: "2026-12-01",
      }),
      201,
    );
  const detail = keep(await m.get(`/api/v1/students/${studentId}`), 200).json();
  keep(
    await m.patch(`/api/v1/students/${studentId}`, { fullName: MARK.renamed, version: detail.version }),
    200,
  );

  // 4. Profile items: teacher quick add (interest) and specialist essential safety note.
  keep(
    await teacher.post(`/api/v1/students/${studentId}/profile-items`, {
      kind: "interest",
      content: MARK.interest,
    }),
    201,
  );
  keep(
    await sp.post(`/api/v1/students/${studentId}/profile-items`, {
      kind: "safety_note",
      content: MARK.safety,
      sourceCode: "N4_PARENT_REPORTED",
    }),
  );
  keep(await teacher.get(`/api/v1/students/${studentId}/teacher-card`), 200);

  // 5. External assessment (S3) + uploaded document with a child-identifying file name.
  const ea = keep(
    await sp.post(`/api/v1/students/${studentId}/external-assessments`, {
      recordType: "developmental_assessment",
      facilityName: MARK.facility,
      facilityType: "clinic",
      examinedOn: "2025-03-10",
      providedBy: "guardian",
      content: { verbatimResult: MARK.verbatim, recommendationsOriginal: MARK.recommendation },
    }),
    201,
  );
  const up = multipart(
    { docType: "external_assessment" },
    { name: MARK.fileName, data: PDF, type: "application/pdf" },
  );
  keep(
    await sp.request({
      method: "POST",
      url: `/api/v1/students/${studentId}/documents`,
      payload: up.payload,
      headers: up.headers,
    }),
    201,
  );
  await w.drain();
  // Owner opens with a reason and reads the content (audited), then a refused request carrying a marker.
  keep(
    await owner.post(`/api/v1/students/${studentId}/sensitive-access`, {
      reasonCode: "verify_record",
      note: MARK.sensitiveNote,
    }),
  );
  keep(await owner.get(`/api/v1/external-assessments/${ea.json().id}`));
  keep(
    await owner.post(`/api/v1/external-assessments/${ea.json().id}/verify`, {
      documentType: "original",
      note: "Đã đối chiếu bản gốc (GIẢ LẬP)",
    }),
  );
  // Own record → refused (second verifier); the error must not echo content.
  keep(await sp.post(`/api/v1/external-assessments/${ea.json().id}/verify`, { documentType: "original" }));
  keep(await teacher.post(`/api/v1/students/${studentId}/profile-items`, { kind: "interest", content: "" }));
  // A child name in a query string must not be echoed or logged (FR-072).
  keep(
    await m.get(
      `/api/v1/students/${studentId}/timeline?fullName=${encodeURIComponent(MARK.childName)}&q=${MARK.queryName}`,
    ),
  );

  // 6. Import a row whose S2 value is rejected (no M1 for a new child, FQ-3).
  const { batchId } = await uploadAndValidate(w, owner, await s2Workbook());
  await w.drain();
  return { w, logs, responses, queued, studentId, batchId };
}

/** Every form of the markers the scan looks for (raw, without diacritics, upper-case without spaces). */
export function markerNeedles(): string[] {
  const out = new Set<string>();
  const add = (s: string) => {
    out.add(s);
    out.add(normalizeVietnameseName(s));
  };
  for (const v of Object.values(MARK)) add(v);
  // Names without the shared synthetic tag (otherwise "(GIẢ LẬP)" alone would match legitimate seed labels).
  for (const v of [MARK.childName, MARK.renamed, MARK.guardianName, MARK.importChild])
    add(v.replace(" (GIẢ LẬP)", ""));
  out.add("23/11/2019");
  out.add("+84 987 650 123");
  return [...out].filter((s) => !/^\(?gi[aả] l[aậ]p\)?$/i.test(s));
}

export const asText = (rows: unknown) => JSON.stringify(rows);

/** Names a marker found in `haystack`, or null (case-insensitive, also without diacritics). */
export function findMarker(haystack: string, needles: string[] = markerNeedles()): string | null {
  const h = haystack.toLowerCase();
  const plain = normalizeVietnameseName(haystack);
  for (const n of needles) {
    const l = n.toLowerCase();
    if (h.includes(l) || plain.includes(normalizeVietnameseName(n))) return n;
  }
  return null;
}

export type { Browser };
