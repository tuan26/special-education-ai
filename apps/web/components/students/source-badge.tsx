import {
  Bot,
  Building2,
  ClipboardList,
  Eye,
  Home,
  Settings,
  Stethoscope,
  type LucideIcon,
} from "lucide-react";
import type { SourceCode } from "@/lib/students/types";
import { vi } from "@/messages/vi";

const ICONS: Record<SourceCode, LucideIcon> = {
  N1_EXTERNAL_PROFESSIONAL: Stethoscope,
  N2_EDUCATIONAL_ASSESSMENT: ClipboardList,
  N3_TEACHER_OBSERVATION: Eye,
  N4_PARENT_REPORTED: Home,
  N5_SPECIALIST_JUDGEMENT: Building2,
  N6_AI_SUGGESTED: Bot,
  SYSTEM: Settings,
};

/** Source of a profile entry (FR-042, FR-084, U6): icon + words such as "Phụ huynh cung cấp". */
export function SourceBadge({ code }: { code: SourceCode }) {
  const Icon = ICONS[code];
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-2 py-0.5 text-xs font-medium text-ink-muted">
      <Icon className="size-3.5" aria-hidden />
      <span className="sr-only">{vi.students.sourcePrefix} </span>
      {vi.students.source[code]}
    </span>
  );
}
