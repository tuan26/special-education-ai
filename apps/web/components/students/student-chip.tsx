import Link from "next/link";
import { cn } from "@/lib/cn";
import { ageLabel, initials } from "@/lib/students/format";
import type { StudentListItem } from "@/lib/students/types";
import { SyntheticLabel } from "./synthetic-label";

export type StudentChipStudent = Pick<
  StudentListItem,
  "fullName" | "preferredName" | "birthMonth" | "photoUrl" | "isSynthetic"
>;

/**
 * Standard child identity (FR-086, U7): photo or initials + full name + everyday name + age, and the
 * "GIẢ LẬP" label for synthetic records. Later features use it on every screen that records data about a child.
 */
export function StudentChip({
  student,
  size = "md",
  href,
  headingLevel,
  today,
  className,
}: {
  student: StudentChipStudent;
  size?: "sm" | "md" | "lg";
  /** Makes the name a link (whole chip stays ≥ 48 px tall). */
  href?: string;
  /** Renders the name as a heading (detail pages). */
  headingLevel?: 1 | 2 | 3;
  /** Fixed "today" for deterministic rendering in tests. */
  today?: Date;
  className?: string;
}) {
  const avatar = { sm: "size-10 text-sm", md: "size-12 text-base", lg: "size-16 text-xl" }[size];
  const nameClass = cn("font-semibold text-ink break-words", size === "lg" ? "text-xl" : "text-base");
  const Name = headingLevel ? (`h${headingLevel}` as const) : "span";
  const age = ageLabel(student.birthMonth, today);
  const name = (
    <Name className={nameClass}>
      {student.fullName}
      {student.preferredName ? (
        <span className="font-normal text-ink-muted"> ({student.preferredName})</span>
      ) : null}
    </Name>
  );
  return (
    <div className={cn("flex min-h-12 min-w-0 items-center gap-3", href && "relative", className)}>
      {student.photoUrl ? (
        <img src={student.photoUrl} alt="" className={cn("shrink-0 rounded-full object-cover", avatar)} />
      ) : (
        <span
          aria-hidden
          className={cn(
            "flex shrink-0 items-center justify-center rounded-full bg-brand-soft font-bold text-brand",
            avatar,
          )}
        >
          {initials(student.fullName)}
        </span>
      )}
      <div className="flex min-w-0 flex-col">
        {href ? (
          <Link href={href} className="underline-offset-4 hover:underline after:absolute after:inset-0">
            {name}
          </Link>
        ) : (
          name
        )}
        <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          <span>{age}</span>
          {student.isSynthetic ? <SyntheticLabel /> : null}
        </div>
      </div>
    </div>
  );
}
