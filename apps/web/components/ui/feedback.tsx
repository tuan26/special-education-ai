import { AlertCircle, CheckCircle2, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { vi } from "@/messages/vi";
import { Button } from "./button";

type Tone = "info" | "success" | "warning" | "danger";
const tones: Record<Tone, { box: string; icon: LucideIcon }> = {
  info: { box: "bg-info-soft text-info border-info/30", icon: Info },
  success: { box: "bg-success-soft text-success border-success/30", icon: CheckCircle2 },
  warning: { box: "bg-warning-soft text-warning border-warning/30", icon: TriangleAlert },
  danger: { box: "bg-danger-soft text-danger border-danger/30", icon: AlertCircle },
};

/** Inline message. Errors use role=alert so screen readers announce them immediately. */
export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  const { box, icon: Icon } = tones[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-control border p-4", box, className)}
    >
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="flex flex-col gap-1 text-sm">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className="text-ink">{children}</div> : null}
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-control bg-line/70", className)} />;
}

/** Loading placeholder for a page: visually a skeleton, announced as "Đang tải…". */
export function PageSkeleton() {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-4">
      <span className="sr-only">{vi.common.loading}</span>
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-card border border-dashed border-line-strong bg-surface px-6 py-10 text-center">
      {Icon ? <Icon className="size-10 text-brand" aria-hidden /> : null}
      <h2 className="text-lg font-semibold">{title}</h2>
      {body ? <p className="max-w-md text-ink-muted">{body}</p> : null}
      {action}
    </section>
  );
}

export function ErrorState({
  title = vi.states.errorTitle,
  body = vi.states.errorBody,
  onRetry,
}: {
  title?: string;
  body?: string;
  onRetry?: () => void;
}) {
  return (
    <section
      role="alert"
      className="flex flex-col items-center gap-3 rounded-card border border-danger/30 bg-danger-soft px-6 py-10 text-center"
    >
      <AlertCircle className="size-10 text-danger" aria-hidden />
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      <p className="max-w-md text-ink-muted">{body}</p>
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry}>
          {vi.common.retry}
        </Button>
      ) : null}
    </section>
  );
}
