import type { Transaction } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { AppError, ValidationError } from "../../../shared/errors.ts";
import type { TenantContext } from "../../authz/index.ts";
import { inStudentTx } from "../core/tx.ts";

/**
 * Records transaction (Lane C): the students tenant transaction (`inStudentTx`: org + user + active role, RLS) plus
 * the database refusals of the records triggers mapped to contract errors (migrations 0018, 0025).
 */
export type Deps = Pick<ServiceDeps, "db" | "clock">;
export type Meta = { ip: string; requestId: string };

export const SecondVerifierRequiredError = () =>
  new AppError(403, "second_verifier_required", "Người tạo hồ sơ không được tự xác minh; cần người thứ hai");
export const ConfirmationRequiredError = () =>
  new AppError(422, "confirmation_required", "Hãy xác nhận câu chữ không làm sai lệch nội dung chuyên môn");
export const SourceChangedError = () =>
  new AppError(409, "source_changed", "Hồ sơ nguồn vừa thay đổi, hãy xem lại trước khi lưu");
export const SourceNotVerifiedError = () =>
  new AppError(422, "source_not_verified", "Chỉ chia sẻ khuyến nghị từ hồ sơ đã xác minh");
export const DocumentInUseError = () =>
  new AppError(409, "document_in_use", "Tài liệu là căn cứ của hồ sơ khám đang hiệu lực, không thể xóa");
export const ImmutableRecordError = () =>
  new AppError(409, "invalid_transition", "Hồ sơ đã xác minh không sửa được; hãy tạo bản đính chính");

export async function inRecordsTx<T>(
  deps: Pick<ServiceDeps, "db">,
  ctx: TenantContext,
  fn: (trx: Transaction<DB>) => Promise<T>,
): Promise<T> {
  try {
    return await inStudentTx(deps, ctx, fn);
  } catch (err) {
    const code = (err as { code?: unknown }).code;
    if (code === "P0025") throw ImmutableRecordError();
    if (code === "P0026") throw SecondVerifierRequiredError();
    if (code === "P0027") throw ValidationError([{ path: "documentIds", message: "Tài liệu không hợp lệ" }]);
    throw err;
  }
}

export const iso = (d: Date | string | null | undefined): string | undefined =>
  d == null ? undefined : new Date(d).toISOString();
