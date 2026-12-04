import { FlaskConical } from "lucide-react";
import { vi } from "@/messages/vi";

/** "GIẢ LẬP" label (FR-069, FR-084): text + icon, never colour alone. Shown for every synthetic record. */
export function SyntheticLabel({ className }: { className?: string }) {
  return (
    <span
      title={vi.students.syntheticTitle}
      className={
        "inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-warning/60 bg-warning-soft px-2 py-0.5 text-xs font-semibold tracking-wide text-warning " +
        (className ?? "")
      }
    >
      <FlaskConical className="size-3.5" aria-hidden />
      {vi.students.synthetic}
      <span className="sr-only">{` — ${vi.students.syntheticTitle}`}</span>
    </span>
  );
}
