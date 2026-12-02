import { ErrorCode, ProblemDetail } from "@sea/contracts";
import { vi } from "../../messages/vi";

/** Codes produced by the client itself (no HTTP response, or an unexpected one). */
export type ClientErrorCode = "network_error" | "invalid_response" | "unknown";
export type ApiErrorCode = ErrorCode | ClientErrorCode;

export interface FieldError {
  path: string;
  message: string;
}

/**
 * Error thrown by the API client. `message` is always a plain Vietnamese sentence safe to show
 * to the user; server detail (`title`) is never shown because it may be English/technical.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly fieldErrors: FieldError[];
  readonly problem: ProblemDetail | undefined;

  constructor(init: {
    status: number;
    code: ApiErrorCode;
    problem?: ProblemDetail;
    fieldErrors?: FieldError[];
  }) {
    super(messageForCode(init.code));
    this.name = "ApiError";
    this.status = init.status;
    this.code = init.code;
    this.problem = init.problem;
    this.fieldErrors = init.fieldErrors ?? init.problem?.errors ?? [];
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

export function messageForCode(code: string): string {
  const messages = vi.apiErrors as Record<string, string>;
  return messages[code] ?? vi.apiErrors.unknown;
}

/** Fallback code when the body is not a valid ProblemDetail. */
function codeForStatus(status: number): ApiErrorCode {
  if (status === 400 || status === 422) return "validation_failed";
  if (status === 401) return "unauthenticated";
  if (status === 404) return "not_found";
  if (status === 409) return "conflict";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "internal_error";
  return "unknown";
}

/** Build an ApiError from a non-2xx response. Never throws. */
export async function errorFromResponse(response: Response): Promise<ApiError> {
  let body: unknown;
  try {
    const text = await response.text();
    body = text ? JSON.parse(text) : undefined;
  } catch {
    // Non-JSON error body: fall back to status-derived code.
  }
  const parsed = ProblemDetail.safeParse(body);
  if (!parsed.success) {
    return new ApiError({ status: response.status, code: codeForStatus(response.status) });
  }
  const known = ErrorCode.safeParse(parsed.data.code);
  return new ApiError({
    status: response.status,
    code: known.success ? known.data : codeForStatus(response.status),
    problem: parsed.data,
  });
}
