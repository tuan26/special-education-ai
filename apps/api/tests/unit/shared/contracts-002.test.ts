import {
  AccessLevel,
  ConsentDenyReason,
  ConsentRequiredProblem,
  ConsentState,
  DevelopmentDomainCode,
  ErrorCode,
  ProblemDetail,
  PurposeCode,
  SourceCode,
} from "@sea/contracts";
import { describe, expect, it } from "vitest";
import { ConsentRequiredError, PURPOSE_CODES } from "../../../src/modules/consent/index.ts";
import { FileNotReadyError } from "../../../src/modules/platform/index.ts";
import { ACCESS_LEVELS } from "../../../src/modules/students/index.ts";
import { toProblem } from "../../../src/shared/errors.ts";

// T036: shared Zod schemas of 002 in @sea/contracts and the three new error codes. Regression for the shared
// contract: every 001 code is still there (additive change only), and the API's own constants match the contract.
const CODES_001 = [
  "validation_failed",
  "unauthenticated",
  "access_token_expired",
  "not_found",
  "mfa_required",
  "reauth_required",
  "module_disabled",
  "tenant_context_required",
  "tenant_context_mismatch",
  "conflict",
  "last_owner",
  "rate_limited",
  "csrf_failed",
  "recovery_not_eligible",
  "recovery_setup_required",
  "internal_error",
];

describe("ErrorCode (shared contract)", () => {
  it("keeps every 001 code in order and only appends the 002 codes (T036, then US1/US2 T052/T064, US3, US4/US5, US7 T135, Lane A2 D-35, US6 T118, Lane J T191/T193, Lane I T195)", () => {
    expect(ErrorCode.options.slice(0, CODES_001.length)).toEqual(CODES_001);
    expect(ErrorCode.options.slice(CODES_001.length)).toEqual([
      "consent_required",
      "real_data_locked",
      "file_not_ready",
      "possible_duplicate",
      "version_conflict",
      "invalid_transition",
      "guardian_required",
      "role_required",
      "lead_exists",
      "relationship_not_verified",
      "method_locked",
      "file_rejected",
      "branch_locked",
      "undo_expired",
      "second_verifier_required",
      "confirmation_required",
      "source_changed",
      "source_not_verified",
      "document_in_use",
      "has_dependent_data",
      "self_verification",
      "branch_code_taken", // T191 (FR-078a)
      "export_scope_changed", // T193 (FR-065a)
      // Lane I T195 (FR-006a, D-40)
      "merge_preview_required",
      "merge_preview_stale",
    ]);
  });

  it("ProblemDetail keeps extension members (409 possible_duplicate candidates)", () => {
    const p = ProblemDetail.parse({
      type: "t",
      title: "x",
      status: 409,
      code: "possible_duplicate",
      candidates: [{ studentCode: "HS00001", branchName: "CN1", inScope: false }],
    });
    expect((p as { candidates?: unknown[] }).candidates).toHaveLength(1);
  });

  it("ConsentRequiredError renders the contract body (purpose + reason only), 409", () => {
    for (const reason of ConsentDenyReason.options) {
      const p = toProblem(new ConsentRequiredError("M2_HEALTH_RECORD", reason));
      expect(ProblemDetail.parse(p)).toBeTruthy();
      const body = ConsentRequiredProblem.parse(p);
      expect(body.code).toBe(reason === "real_data_locked" ? "real_data_locked" : "consent_required");
      expect(body.errors).toEqual([
        { path: "purpose", message: "M2_HEALTH_RECORD" },
        { path: "reason", message: reason },
      ]);
    }
  });

  it("FileNotReadyError is 409 file_not_ready", () => {
    const e = new FileNotReadyError();
    expect([e.status, e.code]).toEqual([409, "file_not_ready"]);
    expect(ErrorCode.parse(toProblem(e).code)).toBe("file_not_ready");
  });
});

describe("shared enums match the API constants (no drift)", () => {
  it("AccessLevel and PurposeCode", () => {
    expect([...AccessLevel.options]).toEqual([...ACCESS_LEVELS]);
    expect([...PurposeCode.options]).toEqual([...PURPOSE_CODES]);
  });
  it("ConsentState, SourceCode (7, N6 + SYSTEM) and the 9 development domains", () => {
    expect(ConsentState.options).toEqual(["granted", "refused", "withdrawn", "conflict", "none"]);
    expect(SourceCode.options).toHaveLength(7);
    expect(DevelopmentDomainCode.options).toHaveLength(9);
  });
});
