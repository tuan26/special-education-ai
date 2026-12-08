import ExcelJS from "exceljs";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { AppError, NotFoundError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import type { TenantContext } from "../../authz/index.ts";
import { type BatchMapping, isS2Field, type ImportField } from "../domain/fields.ts";
import { assertCan, inImportTx } from "./context.ts";

/**
 * Mapping templates per organization (T134, FR-057, `import_mapping_templates.name` unique) and the downloadable
 * XLSX template: Vietnamese instructions sheet + data sheet whose example rows are marked GIẢ LẬP (FR-070).
 * Deleting a template is not offered yet: the table has no DELETE grant (reported to the coordinator).
 */
type Deps = Pick<ServiceDeps, "db">;

export const TEMPLATE_COLUMNS: { header: string; field: ImportField; note: string }[] = [
  { header: "Họ và tên trẻ", field: "student.fullName", note: "Bắt buộc. Tối đa 120 ký tự." },
  {
    header: "Ngày sinh",
    field: "student.dateOfBirth",
    note: "Bắt buộc. Dạng ngày/tháng/năm, ví dụ 17/05/2020.",
  },
  { header: "Giới tính", field: "student.gender", note: "Nam / Nữ / Khác (có thể để trống)." },
  {
    header: "Chi nhánh",
    field: "enrollment.branch",
    note: "Bắt buộc. Mã chi nhánh (ví dụ CN001) hoặc đúng tên chi nhánh trong hệ thống.",
  },
  { header: "Ngày bắt đầu học", field: "enrollment.startsOn", note: "Bắt buộc. Dạng ngày/tháng/năm." },
  {
    header: "Họ tên người giám hộ",
    field: "guardian.fullName",
    note: "Nếu nhập người giám hộ: cần đủ họ tên, SĐT, quan hệ.",
  },
  {
    header: "Số điện thoại người giám hộ",
    field: "guardian.phone",
    note: "Số Việt Nam, ví dụ 0912 345 678.",
  },
  {
    header: "Quan hệ với trẻ",
    field: "guardian.relation",
    note: "Mẹ / Bố / Ông/Bà / Anh/Chị / Người giám hộ / Người chăm sóc khác.",
  },
  {
    header: "Sở thích",
    field: "profile.interest",
    note: "Chỉ được nhập cho trẻ đã có đồng ý lưu hồ sơ giáo dục của gia đình.",
  },
  {
    header: "Điểm mạnh",
    field: "profile.strength",
    note: "Chỉ được nhập cho trẻ đã có đồng ý lưu hồ sơ giáo dục.",
  },
  {
    header: "Nhu cầu hỗ trợ",
    field: "profile.supportNeed",
    note: "Chỉ được nhập cho trẻ đã có đồng ý lưu hồ sơ giáo dục.",
  },
];

const EXAMPLES = [
  [
    "Nguyễn Minh An (GIẢ LẬP)",
    "17/05/2020",
    "Nam",
    "Chi nhánh 1",
    "01/09/2025",
    "Nguyễn Thị Lan (GIẢ LẬP)",
    "0900 000 001",
    "Mẹ",
    "xếp khối",
    "ghi nhớ hình ảnh tốt",
    "",
  ],
  [
    "Trần Bảo Châu (GIẢ LẬP)",
    "03/11/2019",
    "Nữ",
    "Chi nhánh 2",
    "15/09/2025",
    "Trần Văn Hùng (GIẢ LẬP)",
    "0900 000 002",
    "Bố",
    "",
    "",
    "",
  ],
];

export async function templateWorkbook(ctx: TenantContext): Promise<Buffer> {
  assertCan(ctx, "import.run");
  const wb = new ExcelJS.Workbook();
  wb.creator = "Special Education AI (GIẢ LẬP)";
  const guide = wb.addWorksheet("Hướng dẫn");
  guide.columns = [{ width: 32 }, { width: 90 }];
  guide.addRow(["MẪU NHẬP DANH SÁCH TRẺ — dòng ví dụ là GIẢ LẬP, hãy xóa trước khi nhập dữ liệu thật"]).font =
    {
      bold: true,
    };
  guide.addRow([
    "Lưu ý",
    "Chỉ nhận .xlsx hoặc .csv, tối đa 5.000 dòng và 10 MB. Không nhập hồ sơ khám, chẩn đoán, đồng ý hay tệp.",
  ]);
  guide.addRow([
    "Đồng ý lưu hồ sơ giáo dục",
    "Cột Sở thích / Điểm mạnh / Nhu cầu hỗ trợ chỉ được áp cho trẻ đã có đồng ý lưu hồ sơ giáo dục. Trẻ mới tạo từ tệp sẽ bị từ chối các cột này; nhập lại sau khi ghi đồng ý.",
  ]);
  guide.addRow([]);
  guide.addRow(["Cột", "Cách điền"]).font = { bold: true };
  for (const c of TEMPLATE_COLUMNS) guide.addRow([c.header, c.note]);
  const data = wb.addWorksheet("Danh sách trẻ");
  data.addRow(TEMPLATE_COLUMNS.map((c) => c.header)).font = { bold: true };
  for (const e of EXAMPLES) data.addRow(e);
  data.columns.forEach((col) => (col.width = 24));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

interface TemplateMapping {
  columns: { header: string; field: ImportField | null }[];
  dateFormat: BatchMapping["dateFormat"];
  s2SourceCodes: BatchMapping["s2SourceCodes"];
}

export async function listTemplates(deps: Deps, ctx: TenantContext) {
  assertCan(ctx, "import.run");
  return inImportTx(deps.db, ctx, async (trx) => {
    const rows = await trx
      .selectFrom("import_mapping_templates")
      .select(["id", "name", "mapping", "created_by"])
      .orderBy("name")
      .execute();
    return {
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        mapping: r.mapping as TemplateMapping,
        createdByMe: r.created_by === ctx.userId,
      })),
    };
  });
}

export async function createTemplate(
  deps: Deps,
  ctx: TenantContext,
  body: { name: string; mapping: TemplateMapping },
) {
  assertCan(ctx, "import.run");
  if (ctx.activeRole === "admin_staff" && body.mapping.columns.some((c) => c.field && isS2Field(c.field)))
    throw new AppError(400, "validation_failed", "Dữ liệu không hợp lệ", [
      {
        path: "mapping",
        message: "Vai trò hiện tại không được nhập trường điểm mạnh/sở thích/nhu cầu hỗ trợ",
      },
    ]);
  return inImportTx(deps.db, ctx, async (trx) => {
    const exists = await trx
      .selectFrom("import_mapping_templates")
      .select("id")
      .where("name", "=", body.name)
      .executeTakeFirst();
    if (exists) throw new AppError(409, "conflict", "Đã có mẫu ánh xạ trùng tên");
    const id = newId();
    await trx
      .insertInto("import_mapping_templates")
      .values({
        id,
        organization_id: ctx.organizationId,
        name: body.name,
        mapping: JSON.stringify(body.mapping),
        created_by: ctx.userId,
      })
      .execute();
    return { id, name: body.name, mapping: body.mapping, createdByMe: true };
  });
}

/**
 * Deletes a mapping template (FR-057; migration 0026 DELETE grant + policy). The creator or the owner may delete it;
 * batches that used it keep their own copy of the mapping (`mapping_template_id` → NULL).
 */
export async function deleteTemplate(deps: Deps, ctx: TenantContext, id: string): Promise<void> {
  assertCan(ctx, "import.run");
  await inImportTx(deps.db, ctx, async (trx) => {
    const t = await trx
      .selectFrom("import_mapping_templates")
      .select(["id", "created_by"])
      .where("id", "=", id)
      .executeTakeFirst();
    if (!t || (t.created_by !== ctx.userId && ctx.activeRole !== "owner")) throw NotFoundError();
    await trx.deleteFrom("import_mapping_templates").where("id", "=", id).execute();
  });
}
