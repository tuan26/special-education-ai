import type { Metadata } from "next";
import { Suspense } from "react";
import { ActivateForm } from "@/components/auth/activate-form";
import { PageSkeleton } from "@/components/ui/feedback";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.auth.activate.title };

export default function ActivatePage() {
  return (
    <>
      <h1 className="text-2xl font-bold">{vi.auth.activate.title}</h1>
      <Suspense fallback={<PageSkeleton />}>
        <ActivateForm />
      </Suspense>
    </>
  );
}
