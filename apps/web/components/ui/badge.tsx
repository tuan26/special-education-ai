import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Tone = "neutral" | "success" | "warning" | "info" | "brand" | "danger";
const tones: Record<Tone, string> = {
  neutral: "bg-canvas text-ink border-line-strong",
  success: "bg-success-soft text-success border-success/40",
  warning: "bg-warning-soft text-warning border-warning/40",
  info: "bg-info-soft text-info border-info/40",
  brand: "bg-brand-soft text-brand border-brand/40",
  danger: "bg-danger-soft text-danger border-danger/40",
};

/** Status badge: always text, colour is never the only signal (ux-design.md §Design system). */
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-sm font-medium whitespace-nowrap",
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}
