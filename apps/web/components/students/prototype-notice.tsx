"use client";

import { FlaskConical } from "lucide-react";
import { STUDENT_DATA_KIND } from "@/lib/students/use-student-data";
import { vi } from "@/messages/vi";

/** Visible on every 002 screen while the synthetic adapter is active (dev/test builds only). Kept to one short line
 * so the teacher card still fits on a phone screen. */
export function PrototypeNotice() {
  if (STUDENT_DATA_KIND !== "mock") return null;
  return (
    <p
      role="note"
      className="flex items-start gap-2 rounded-control border border-dashed border-warning/50 bg-warning-soft px-3 py-1.5 text-xs font-medium text-warning"
    >
      <FlaskConical className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      {vi.students.prototypeNotice}
    </p>
  );
}
