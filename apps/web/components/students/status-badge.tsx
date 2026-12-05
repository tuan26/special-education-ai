import { Badge } from "@/components/ui/badge";
import type { EnrollmentStatus, GuardianRelationship } from "@/lib/students/types";
import { vi } from "@/messages/vi";

type Tone = "neutral" | "success" | "warning" | "info" | "brand" | "danger";

export type StatusBadgeProps =
  | { kind: "enrollment"; value: EnrollmentStatus }
  | { kind: "verification"; value: "unverified" | "verified" | "superseded" | "unverifiable" }
  | { kind: "link"; value: GuardianRelationship["accountLinks"][number]["status"] }
  | { kind: "relation"; value: GuardianRelationship["status"] };

const TONES: { [K in StatusBadgeProps["kind"]]: Record<string, Tone> } = {
  enrollment: {
    intake: "info",
    active: "success",
    paused: "warning",
    withdrawn: "neutral",
    merged: "neutral",
  },
  verification: { unverified: "warning", verified: "success", superseded: "neutral", unverifiable: "danger" },
  link: { pending: "warning", verified: "success", rejected: "neutral", revoked: "neutral" },
  relation: { active: "success", restricted: "danger", ended: "neutral" },
};

const LABELS: { [K in StatusBadgeProps["kind"]]: Record<string, string> } = {
  enrollment: vi.students.enrollment,
  verification: vi.students.verification,
  link: vi.students.link,
  relation: vi.students.relationStatus,
};

/** Text status badge for 002 states (FR-084): the Vietnamese label carries the meaning, colour only reinforces. */
export function StatusBadge(props: StatusBadgeProps) {
  return <Badge tone={TONES[props.kind][props.value] ?? "neutral"}>{statusLabel(props)}</Badge>;
}

export const statusLabel = (props: StatusBadgeProps) => LABELS[props.kind][props.value] ?? "";
