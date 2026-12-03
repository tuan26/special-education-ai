import type { ErrorCode } from "@sea/contracts";

/**
 * Application errors rendered as RFC 9457 problem+json (T031, contracts/api-v1.md).
 * Out-of-scope resources MUST use NotFoundError so they are indistinguishable from missing ones (FR-023).
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    readonly title: string,
    readonly errors?: { path: string; message: string }[],
  ) {
    super(title);
  }
}

export const NotFoundError = () => new AppError(404, "not_found", "Không tìm thấy");
export const UnauthenticatedError = () => new AppError(401, "unauthenticated", "Vui lòng đăng nhập");
export const ForbiddenError = (
  code: Extract<
    ErrorCode,
    | "mfa_required"
    | "reauth_required"
    | "module_disabled"
    | "tenant_context_required"
    | "tenant_context_mismatch"
    | "csrf_failed"
    | "recovery_setup_required"
    | "recovery_not_eligible"
  >,
) => new AppError(403, code, "Không thể thực hiện thao tác này");
export const ValidationError = (errors: { path: string; message: string }[]) =>
  new AppError(400, "validation_failed", "Dữ liệu không hợp lệ", errors);
export const RateLimitedError = () =>
  new AppError(429, "rate_limited", "Bạn thao tác quá nhanh, vui lòng thử lại sau");

export function toProblem(err: AppError) {
  return {
    type: `https://errors.sea.invalid/${err.code}`,
    title: err.title,
    status: err.status,
    code: err.code,
    ...(err.errors ? { errors: err.errors } : {}),
  };
}
