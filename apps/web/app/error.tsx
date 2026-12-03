"use client";

import { ErrorState } from "@/components/ui/feedback";

/** Route-level error boundary: never shows technical details (FR-032a). */
export default function RouteError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="main" className="mx-auto max-w-xl px-4 py-12">
      <ErrorState onRetry={reset} />
    </main>
  );
}
