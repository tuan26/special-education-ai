"use client";

import { ShieldAlert } from "lucide-react";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { messageForCode } from "@/lib/api/errors";
import { vi } from "@/messages/vi";

/** Consent-gate refusals (409 consent_required / real_data_locked) are not system errors. */
const GATE_CODES = ["consent_required", "real_data_locked"] as const;
type GateCode = (typeof GATE_CODES)[number];

/** The gate code of an error message (the client builds every message from its code, see ApiError). */
export function gateCodeOf(message: string, code?: string): GateCode | null {
  if (code && (GATE_CODES as readonly string[]).includes(code)) return code as GateCode;
  return GATE_CODES.find((c) => messageForCode(c) === message) ?? null;
}

/**
 * Error state for every student screen (Lane H, FR-017): a missing consent shows the consent message with its own
 * title (not "Đã có lỗi xảy ra") and no retry button, because retrying cannot help until consent is recorded.
 */
export function StudentErrorState({
  message,
  code,
  onRetry,
}: {
  message: string;
  code?: string | undefined;
  onRetry?: () => void;
}) {
  const gate = gateCodeOf(message, code);
  if (gate)
    return (
      <EmptyState
        icon={ShieldAlert}
        title={vi.students.gate[gate === "consent_required" ? "consentTitle" : "realDataTitle"]}
        body={message}
      />
    );
  return <ErrorState body={message} {...(onRetry ? { onRetry } : {})} />;
}
