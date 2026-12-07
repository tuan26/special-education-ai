import { fileURLToPath } from "node:url";
import type { Transaction } from "kysely";
import PDFDocument from "pdfkit";
import type { DB } from "../../../db/types.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import {
  readFileContentTx,
  toCsv,
  type BundleEntry,
  type BundleSubject,
  type FileStorage,
  type Sheet,
} from "../../platform/index.ts";
import {
  CARE_ROLE_LABEL,
  CONSENT_LABEL,
  consentStateOf,
  DATA_STATE_LABEL,
  dateText,
  DOMAIN_LABEL,
  GENDER_LABEL,
  PURPOSE_LABEL,
  PURPOSES,
  RELATION_LABEL,
  RELATION_STATUS_LABEL,
  STATUS_LABEL,
  SYNTHETIC_LABEL,
} from "./shared.ts";

/**
 * Full bundle of ONE child `students.full_bundle` (T155, FR-066, R2-14): `student.json` (structured data), `bang/*.csv`
 * (tables, formula injection neutralized), `tom-tat.pdf` (readable summary, pdfkit + self-hosted Be Vietnam Pro font,
 * "GIẢ LẬP" on every page of a synthetic child) and `tep-goc/` (original files, CLEAN only — readFileContentTx refuses
 * any other scan state). Runs in the export job with the requester's signed role: per-child RLS decides every row.
 * S3 (assessment content, S3 documents) is included only when the request carried `s3=1` (open sensitive-access
 * session with reason `full_export`) AND the requester still has S3 at build time; otherwise S3 is absent and the
 * manifest says so. Nothing about the child is logged.
 */
export const FULL_BUNDLE_KEY = "students.full_bundle";
const FONT_REGULAR = fileURLToPath(new URL("./fonts/BeVietnamPro-Regular.ttf", import.meta.url));
const FONT_BOLD = fileURLToPath(new URL("./fonts/BeVietnamPro-Bold.ttf", import.meta.url));

export class BundleChildNotVisibleError extends Error {
  constructor() {
    super("child not visible to the requester");
    this.name = "BundleChildNotVisibleError";
  }
}

interface BundleData {
  generatedAt: string;
  label: string | null;
  includesS3: boolean;
  student: Record<string, unknown>;
  guardians: Record<string, unknown>[];
  enrollments: Record<string, unknown>[];
  assignments: Record<string, unknown>[];
  consents: Record<string, string>;
  consentRecords: Record<string, unknown>[];
  developmentProfile: Record<string, unknown>[];
  profileItems: Record<string, unknown>[];
  priorAssessments: Record<string, unknown>[];
  externalAssessments: Record<string, unknown>[];
  documents: Record<string, unknown>[];
}

async function collect(trx: Transaction<DB>, studentId: string, wantS3: boolean, now: Date) {
  const s = await trx
    .selectFrom("students as s")
    .innerJoin("branches as b", "b.id", "s.current_branch_id")
    .leftJoin("student_details as d", "d.student_id", "s.id")
    .select([
      "s.id",
      "s.student_code",
      "s.full_name",
      "s.preferred_name",
      "s.enrollment_status",
      "s.is_synthetic",
      "b.name as branch_name",
      "d.date_of_birth",
      "d.dob_precision",
      "d.gender",
      "d.home_language",
      "d.group_label",
      "d.student_id as details_id",
    ])
    .where("s.id", "=", studentId)
    .executeTakeFirst();
  // S1 is required for a full export (owner / branch manager of the child): no details row = not allowed any more.
  if (!s || !s.details_id) throw new BundleChildNotVisibleError();
  const levels = (
    await trx
      .selectNoFrom((eb) => eb.fn<string[]>("app_student_levels", [eb.val(studentId)]).as("l"))
      .executeTakeFirstOrThrow()
  ).l;
  const includesS3 = wantS3 && levels.includes("S3");

  const guardians = await trx
    .selectFrom("guardian_relationships as r")
    .innerJoin("guardians as g", "g.id", "r.guardian_id")
    .select([
      "g.full_name",
      "g.phone_e164",
      "g.email",
      "g.address",
      "r.relation_type",
      "r.has_consent_authority",
      "r.may_be_contacted",
      "r.is_primary_contact",
      "r.status",
      "r.verification_status",
      "r.starts_on",
      "r.ends_on",
    ])
    .where("r.student_id", "=", studentId)
    .orderBy("r.created_at")
    .execute();
  const enrollments = await trx
    .selectFrom("enrollments as e")
    .innerJoin("branches as b", "b.id", "e.branch_id")
    .select(["b.name", "e.status", "e.starts_on", "e.ends_on", "e.end_reason_code"])
    .where("e.student_id", "=", studentId)
    .orderBy("e.starts_on")
    .execute();
  const assignments = await trx
    .selectFrom("student_assignments as a")
    .innerJoin("memberships as m", "m.id", "a.membership_id")
    .innerJoin("users as u", "u.id", "m.user_id")
    .select(["u.display_name", "a.care_role", "a.starts_on", "a.ends_on"])
    .where("a.student_id", "=", studentId)
    .orderBy("a.starts_on")
    .execute();
  const consents: Record<string, string> = {};
  for (const p of PURPOSES) consents[p] = await consentStateOf(trx, studentId, p);
  const consentRecords = await trx
    .selectFrom("consent_records as c")
    .innerJoin("consent_record_items as i", "i.record_id", "c.id")
    .select(["c.kind", "c.method", "c.signed_on", "i.purpose_code", "i.decision"])
    .where("c.student_id", "=", studentId)
    .orderBy("c.signed_on")
    .execute();
  const domains = await trx
    .selectFrom("development_profile_domains")
    .select([
      "domain_code",
      "data_state",
      "current_description",
      "does_well",
      "difficulties",
      "source_code",
      "recorded_on",
    ])
    .where("student_id", "=", studentId)
    .orderBy("domain_code")
    .execute();
  const items = await trx
    .selectFrom("student_profile_items")
    .select([
      "kind",
      "content",
      "domain_code",
      "category",
      "source_code",
      "status",
      "occurred_on",
      "recorded_on",
    ])
    .where("student_id", "=", studentId)
    .orderBy("recorded_on")
    .execute();
  const prior = await trx
    .selectFrom("prior_educational_assessments")
    .selectAll()
    .where("student_id", "=", studentId)
    .execute();
  const assessments = await trx
    .selectFrom("external_assessments")
    .select([
      "id",
      "record_type",
      "specialty",
      "facility_name",
      "facility_type",
      "examined_on",
      "verification_status",
    ])
    .where("student_id", "=", studentId)
    .orderBy("examined_on")
    .execute();
  const contents = includesS3
    ? await trx
        .selectFrom("external_assessment_contents")
        .select(["assessment_id", "verbatim_result", "recommendations_original", "tool_name"])
        .where("student_id", "=", studentId)
        .execute()
    : [];
  let docsQ = trx
    .selectFrom("student_documents")
    .select(["id", "doc_type", "sensitivity", "file_object_id", "display_name", "created_at"])
    .where("student_id", "=", studentId)
    .where("deleted_at", "is", null);
  if (!includesS3) docsQ = docsQ.where("sensitivity", "<>", "S3");
  const documents = await docsQ.orderBy("created_at").execute();

  const data: BundleData = {
    generatedAt: now.toISOString(),
    label: s.is_synthetic ? SYNTHETIC_LABEL : null,
    includesS3,
    student: {
      studentCode: s.student_code,
      fullName: s.full_name,
      preferredName: s.preferred_name,
      dateOfBirth: dateText(s.date_of_birth),
      dobPrecision: s.dob_precision,
      gender: s.gender,
      homeLanguage: s.home_language,
      groupLabel: s.group_label,
      branch: s.branch_name,
      enrollmentStatus: s.enrollment_status,
    },
    guardians: guardians.map((g) => ({
      fullName: g.full_name,
      phone: g.phone_e164,
      email: g.email,
      address: g.address,
      relationType: g.relation_type,
      hasConsentAuthority: g.has_consent_authority,
      mayBeContacted: g.may_be_contacted,
      isPrimaryContact: g.is_primary_contact,
      status: g.status,
      verificationStatus: g.verification_status,
      startsOn: dateText(g.starts_on),
      endsOn: dateText(g.ends_on) || null,
    })),
    enrollments: enrollments.map((e) => ({
      branch: e.name,
      status: e.status,
      startsOn: dateText(e.starts_on),
      endsOn: dateText(e.ends_on) || null,
      endReasonCode: e.end_reason_code,
    })),
    assignments: assignments.map((a) => ({
      staff: a.display_name,
      careRole: a.care_role,
      startsOn: dateText(a.starts_on),
      endsOn: dateText(a.ends_on) || null,
    })),
    consents,
    consentRecords: consentRecords.map((c) => ({
      kind: c.kind,
      method: c.method,
      signedOn: dateText(c.signed_on),
      purpose: c.purpose_code,
      decision: c.decision,
    })),
    developmentProfile: domains.map((d) => ({
      domain: d.domain_code,
      dataState: d.data_state,
      description: d.current_description,
      doesWell: d.does_well,
      difficulties: d.difficulties,
      source: d.source_code,
      recordedOn: dateText(d.recorded_on) || null,
    })),
    profileItems: items.map((i) => ({
      kind: i.kind,
      content: i.content,
      domain: i.domain_code,
      category: i.category,
      source: i.source_code,
      status: i.status,
      occurredOn: dateText(i.occurred_on) || null,
      recordedOn: dateText(i.recorded_on),
    })),
    priorAssessments: prior.map((p) => ({
      assessor: p.assessor,
      assessedOn: dateText(p.assessed_on),
      toolName: (p as { tool_name?: string | null }).tool_name ?? null,
      summary: p.summary,
    })),
    externalAssessments: assessments.map((a) => {
      const c = contents.find((x) => x.assessment_id === a.id);
      return {
        recordType: a.record_type,
        specialty: a.specialty,
        facilityName: a.facility_name,
        facilityType: a.facility_type,
        examinedOn: dateText(a.examined_on),
        verificationStatus: a.verification_status,
        ...(c
          ? {
              content: {
                verbatimResult: c.verbatim_result,
                recommendations: c.recommendations_original,
                toolName: c.tool_name,
              },
            }
          : {}),
      };
    }),
    documents: documents.map((d) => ({
      id: d.id,
      docType: d.doc_type,
      sensitivity: d.sensitivity,
      displayName: d.display_name,
      uploadedAt: new Date(d.created_at).toISOString(),
    })),
  };
  return { data, documents };
}

function sheetsOf(data: BundleData): Record<string, Sheet> {
  const label = data.label ?? "";
  const withLabel = (rows: Record<string, unknown>[]) => rows.map((r) => ({ label, ...r }));
  const lc = { key: "label", header: "Nhãn" };
  return {
    "bang/nguoi-giam-ho.csv": {
      name: "Người giám hộ",
      columns: [
        lc,
        { key: "fullName", header: "Họ tên" },
        { key: "phone", header: "Số điện thoại" },
        { key: "email", header: "Email" },
        { key: "relation", header: "Quan hệ" },
        { key: "status", header: "Trạng thái" },
        { key: "verificationStatus", header: "Xác minh" },
      ],
      rows: withLabel(
        data.guardians.map((g) => ({
          ...g,
          relation: RELATION_LABEL[String(g.relationType)] ?? g.relationType,
          status: RELATION_STATUS_LABEL[String(g.status)] ?? g.status,
        })),
      ),
    },
    "bang/theo-hoc.csv": {
      name: "Lịch sử theo học",
      columns: [
        lc,
        { key: "branch", header: "Chi nhánh" },
        { key: "status", header: "Trạng thái" },
        { key: "startsOn", header: "Từ ngày" },
        { key: "endsOn", header: "Đến ngày" },
      ],
      rows: withLabel(
        data.enrollments.map((e) => ({ ...e, status: STATUS_LABEL[String(e.status)] ?? e.status })),
      ),
    },
    "bang/phan-cong.csv": {
      name: "Phân công",
      columns: [
        lc,
        { key: "staff", header: "Người phụ trách" },
        { key: "role", header: "Vai trò" },
        { key: "startsOn", header: "Từ ngày" },
        { key: "endsOn", header: "Đến ngày" },
      ],
      rows: withLabel(
        data.assignments.map((a) => ({ ...a, role: CARE_ROLE_LABEL[String(a.careRole)] ?? a.careRole })),
      ),
    },
    "bang/dong-y.csv": {
      name: "Đồng ý",
      columns: [lc, { key: "purpose", header: "Mục đích" }, { key: "state", header: "Trạng thái hiện tại" }],
      rows: withLabel(
        PURPOSES.map((p) => ({
          purpose: PURPOSE_LABEL[p],
          state: CONSENT_LABEL[data.consents[p] ?? "none"],
        })),
      ),
    },
    "bang/ho-so-phat-trien.csv": {
      name: "Hồ sơ phát triển",
      columns: [
        lc,
        { key: "domain", header: "Lĩnh vực" },
        { key: "state", header: "Tình trạng dữ liệu" },
        { key: "description", header: "Mô tả" },
        { key: "source", header: "Nguồn" },
      ],
      rows: withLabel(
        data.developmentProfile.map((d) => ({
          ...d,
          domain: DOMAIN_LABEL[String(d.domain)] ?? d.domain,
          state: DATA_STATE_LABEL[String(d.dataState)] ?? d.dataState,
        })),
      ),
    },
    "bang/muc-ho-so.csv": {
      name: "Điểm mạnh, sở thích, nhu cầu",
      columns: [
        lc,
        { key: "kind", header: "Loại" },
        { key: "content", header: "Nội dung" },
        { key: "source", header: "Nguồn" },
        { key: "recordedOn", header: "Ngày ghi nhận" },
      ],
      rows: withLabel(data.profileItems),
    },
    "bang/ho-so-kham.csv": {
      name: "Hồ sơ khám",
      columns: [
        lc,
        { key: "recordType", header: "Loại hồ sơ" },
        { key: "facilityName", header: "Cơ sở" },
        { key: "examinedOn", header: "Ngày khám" },
        { key: "verificationStatus", header: "Xác minh" },
        { key: "result", header: "Kết quả (chỉ khi có quyền S3)" },
      ],
      rows: withLabel(
        data.externalAssessments.map((a) => ({
          ...a,
          result: (a.content as { verbatimResult?: string } | undefined)?.verbatimResult ?? "",
        })),
      ),
    },
  };
}

/** Readable PDF summary (Vietnamese, self-hosted font); synthetic children carry "GIẢ LẬP" on every page. */
export function renderSummaryPdf(data: BundleData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 48,
      bufferPages: true,
      info: { Title: "Tóm tắt hồ sơ trẻ", Producer: "Giáo dục Đặc biệt" },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.registerFont("regular", FONT_REGULAR);
    doc.registerFont("bold", FONT_BOLD);
    const h = (t: string) =>
      doc.moveDown(0.6).font("bold").fontSize(13).text(t).font("regular").fontSize(10.5);
    const line = (k: string, v: unknown) => doc.text(`${k}: ${v == null || v === "" ? "—" : String(v)}`);

    doc.font("bold").fontSize(18).text("Tóm tắt hồ sơ trẻ");
    doc
      .font("regular")
      .fontSize(10)
      .text(`Tạo lúc ${data.generatedAt.slice(0, 16).replace("T", " ")} (UTC)`);
    if (!data.includesS3)
      doc.text(
        "Bản này không có nội dung hồ sơ khám (S3): người xuất không mở quyền xem có lý do để xuất trọn bộ.",
      );
    const st = data.student;
    h("Thông tin cơ bản");
    line("Họ tên", st.fullName);
    line("Tên thường gọi", st.preferredName);
    line("Mã học sinh", st.studentCode);
    line("Ngày sinh", st.dateOfBirth);
    line("Giới tính", GENDER_LABEL[String(st.gender)] ?? st.gender);
    line("Chi nhánh", st.branch);
    line("Trạng thái theo học", STATUS_LABEL[String(st.enrollmentStatus)] ?? st.enrollmentStatus);
    h("Người giám hộ");
    if (!data.guardians.length) doc.text("Chưa có.");
    for (const g of data.guardians)
      doc.text(
        `• ${String(g.fullName)} — ${RELATION_LABEL[String(g.relationType)] ?? ""}, ${
          RELATION_STATUS_LABEL[String(g.status)] ?? ""
        }, ${g.verificationStatus === "verified" ? "đã xác minh" : "chưa xác minh"}`,
      );
    h("Người phụ trách");
    if (!data.assignments.length) doc.text("Chưa có.");
    for (const a of data.assignments)
      doc.text(
        `• ${String(a.staff)} — ${CARE_ROLE_LABEL[String(a.careRole)] ?? ""} (từ ${String(a.startsOn)})`,
      );
    h("Trạng thái đồng ý");
    for (const p of PURPOSES) line(PURPOSE_LABEL[p], CONSENT_LABEL[data.consents[p] ?? "none"]);
    h("Hồ sơ phát triển");
    for (const d of data.developmentProfile)
      line(
        DOMAIN_LABEL[String(d.domain)] ?? String(d.domain),
        DATA_STATE_LABEL[String(d.dataState)] ?? d.dataState,
      );
    h("Hồ sơ khám (thông tin chung)");
    if (!data.externalAssessments.length) doc.text("Chưa có.");
    for (const a of data.externalAssessments)
      doc.text(`• ${String(a.examinedOn)} — ${String(a.facilityName)} (${String(a.verificationStatus)})`);
    h("Tệp gốc kèm theo");
    doc.text(`${data.documents.length} tệp (thư mục tep-goc/, chỉ tệp đã quét sạch).`);

    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      if (data.label)
        doc
          .font("bold")
          .fontSize(11)
          .fillColor("#b42318")
          .text(`${data.label} — dữ liệu thử nghiệm`, 48, 20, {
            lineBreak: false,
          });
      doc.fillColor("#000000");
    }
    doc.end();
  });
}

const EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** Levels a full bundle can hold (S0 is implied by S1; S3 needs a live session, its base grant is S3M). */
export const BUNDLE_LEVELS = ["S1", "S2", "S2F", "S3M"] as const;

/**
 * Download re-check (T155, founder rule "kiểm quyền lúc tạo và lúc tải"): the requester must STILL hold, for THAT
 * child, S1 and every level the bundle was requested with (a consent withdrawal removes S2/S2F or S3M for non-owners,
 * FR-018c), and the active role must still cover the child's current branch. No child reference → refused.
 */
export async function canDownloadFullBundle(
  trx: Transaction<DB>,
  ctx: TenantContext,
  subject: BundleSubject,
): Promise<boolean> {
  if (!subject.studentId || !subject.levels) return false;
  const levels = (
    await trx
      .selectNoFrom((eb) => eb.fn<string[]>("app_student_levels", [eb.val(subject.studentId)]).as("l"))
      .executeTakeFirstOrThrow()
  ).l;
  if (!levels.includes("S1") || !subject.levels.every((l) => levels.includes(l))) return false;
  const s = await trx
    .selectFrom("students")
    .select("current_branch_id")
    .where("id", "=", subject.studentId)
    .executeTakeFirst();
  return !!s && can(ctx, "export.student_bundle", { branchId: s.current_branch_id }).allowed;
}

/** The bundle exporter registered with the platform (`registerBundleExporter`). */
export function fullBundleExporter(deps: { storage: FileStorage | null; now: () => Date }) {
  return {
    key: FULL_BUNDLE_KEY,
    action: "export.student_bundle" as const,
    canDownload: canDownloadFullBundle,
    async *build(
      trx: Transaction<DB>,
      _ctx: TenantContext,
      params: Record<string, string>,
    ): AsyncIterable<BundleEntry> {
      const studentId = params.studentId ?? "";
      const { data, documents } = await collect(trx, studentId, params.s3 === "1", deps.now());
      const files: { path: string; content: Buffer }[] = [];
      const included: Record<string, unknown>[] = [];
      for (const d of documents) {
        if (!deps.storage) break;
        try {
          const { file, content } = await readFileContentTx(trx, deps.storage, d.file_object_id);
          const chunks: Buffer[] = [];
          for await (const c of content) chunks.push(Buffer.from(c as Buffer));
          const ext = EXT[file.content_type.split(";")[0]!.trim()] ?? "bin";
          const path = `tep-goc/${d.id}.${ext}`;
          files.push({ path, content: Buffer.concat(chunks) });
          included.push({ documentId: d.id, path });
        } catch {
          // Not clean (pending/failed/infected) or missing: never exported (FR-051a); listed as not included.
          included.push({ documentId: d.id, path: null });
        }
      }
      yield {
        path: "student.json",
        content: Buffer.from(JSON.stringify({ ...data, files: included }, null, 2), "utf8"),
      };
      for (const [path, sheet] of Object.entries(sheetsOf(data))) yield { path, content: toCsv([sheet]) };
      yield { path: "tom-tat.pdf", content: await renderSummaryPdf(data) };
      for (const f of files) yield f;
    },
  };
}
