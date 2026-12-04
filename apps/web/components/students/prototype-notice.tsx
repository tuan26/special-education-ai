"use client";

import { Alert } from "@/components/ui/feedback";
import { STUDENT_DATA_KIND } from "@/lib/students/use-student-data";
import { vi } from "@/messages/vi";

/** Visible on every 002 screen while the synthetic adapter is active (dev/test builds only). */
export function PrototypeNotice() {
  if (STUDENT_DATA_KIND !== "mock") return null;
  return <Alert tone="warning">{vi.students.prototypeNotice}</Alert>;
}
