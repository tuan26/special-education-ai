import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyEmail } from "@/components/auth/verify-email";
import { PageSkeleton } from "@/components/ui/feedback";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.verifyEmail.title };

export default function VerifyEmailPage() {
  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">{vi.verifyEmail.title}</h1>
      <Suspense fallback={<PageSkeleton />}>
        <VerifyEmail />
      </Suspense>
    </>
  );
}
