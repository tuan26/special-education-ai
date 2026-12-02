import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetForm } from "@/components/auth/reset-form";
import { PageSkeleton } from "@/components/ui/feedback";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.auth.reset.title };

export default function ResetPasswordPage() {
  return (
    <>
      <h1 className="text-2xl font-bold">{vi.auth.reset.title}</h1>
      <p className="mt-1 mb-6 text-ink-muted">{vi.auth.reset.description}</p>
      <Suspense fallback={<PageSkeleton />}>
        <ResetForm />
      </Suspense>
    </>
  );
}
