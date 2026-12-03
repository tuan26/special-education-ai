import type { Metadata } from "next";
import { Suspense } from "react";
import { MfaSetupFlow } from "@/components/auth/mfa-setup-flow";
import { PageSkeleton } from "@/components/ui/feedback";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.auth.mfaSetup.title };

export default function MfaSetupPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">{vi.auth.mfaSetup.title}</h1>
      <Suspense fallback={<PageSkeleton />}>
        <MfaSetupFlow />
      </Suspense>
    </>
  );
}
