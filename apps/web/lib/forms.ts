import { ApiError } from "./api/errors";

/** Any thrown value as an ApiError (unknown errors become a generic, safe message). */
export const toApiError = (error: unknown): ApiError =>
  error instanceof ApiError ? error : new ApiError({ status: 0, code: "unknown" });

/** Server field errors keyed by path (first message per field). Messages are Vietnamese from the API. */
export function fieldErrorMap(error: ApiError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of error.fieldErrors) if (!(f.path in out)) out[f.path] = f.message;
  return out;
}

/** Splits server errors into the ones shown next to known fields and a form-level message for the rest. */
export function splitApiError(
  error: ApiError,
  knownFields: readonly string[],
): { fields: Record<string, string>; form: string | null } {
  const all = fieldErrorMap(error);
  const fields: Record<string, string> = {};
  const other: string[] = [];
  for (const [path, message] of Object.entries(all)) {
    if (knownFields.includes(path)) fields[path] = message;
    else other.push(message);
  }
  if (Object.keys(all).length === 0) return { fields, form: error.message };
  return { fields, form: other.length ? other.join(" ") : null };
}

/** Thrown when the person closes the "confirm again" dialog: callers stay quiet (no error message). */
export class ReauthCancelled extends Error {
  constructor() {
    super("reauth_cancelled");
    this.name = "ReauthCancelled";
  }
}
export const isReauthCancelled = (error: unknown) => error instanceof ReauthCancelled;
