import { cn } from "@/lib/cn";
import type { Completeness } from "@/lib/students/types";
import { format, vi } from "@/messages/vi";

/**
 * Profile completeness (FR-043a): "Hồ sơ đủ 6/8 nhóm" in words + a thin bar. Describes the record, not the child;
 * never used to sort or rank (FR-081a).
 */
export function CompletenessMeter({
  value,
  compact,
  className,
}: {
  value: Pick<Completeness, "done" | "total">;
  compact?: boolean;
  className?: string;
}) {
  const full = value.done >= value.total;
  const label = full ? vi.students.completeness.full : format(vi.students.completeness.label, value);
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <span
        className={cn("text-sm", full ? "text-success font-medium" : "text-ink-muted", compact && "text-xs")}
      >
        {label}
      </span>
      <span aria-hidden className="block h-1.5 w-full max-w-40 overflow-hidden rounded-full bg-line">
        <span
          className={cn("block h-full rounded-full", full ? "bg-success" : "bg-brand")}
          style={{ width: `${Math.round((value.done / value.total) * 100)}%` }}
        />
      </span>
    </div>
  );
}
