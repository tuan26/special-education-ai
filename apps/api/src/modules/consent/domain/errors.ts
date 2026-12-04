import type { ErrorCode } from "@sea/contracts";
import { AppError } from "../../../shared/errors.ts";
import type { PurposeCode } from "./purposes.ts";

export type ConsentDenyReason =
  | "consent_missing"
  | "consent_refused"
  | "consent_withdrawn"
  | "consent_conflict"
  | "real_data_locked"
  | "unknown";

/**
 * 409 consent_required (or 409 real_data_locked) — contracts/api-v1.md "Quy ước chung". The body carries only the
 * purpose and reason codes (no child data). The two codes are not yet in @sea/contracts ErrorCode; T036 (common
 * schemas) adds them — until then they are cast here.
 */
export class ConsentRequiredError extends AppError {
  constructor(
    readonly purpose: PurposeCode,
    readonly reason: ConsentDenyReason,
  ) {
    super(
      409,
      (reason === "real_data_locked" ? "real_data_locked" : "consent_required") as ErrorCode,
      "Chưa đủ căn cứ xử lý dữ liệu cho mục đích này",
      [
        { path: "purpose", message: purpose },
        { path: "reason", message: reason },
      ],
    );
  }
}

/** Thrown by a ConsentCheckpoint inside a background job: stop the part of the job belonging to `purpose` (FR-017b). */
export class ConsentWithdrawnDuringJobError extends Error {
  readonly code = "stopped_consent" as const;
  constructor(
    readonly purpose: PurposeCode,
    readonly reason: ConsentDenyReason,
  ) {
    super(`consent gate denied ${purpose}: ${reason}`);
    this.name = "ConsentWithdrawnDuringJobError";
  }
}
