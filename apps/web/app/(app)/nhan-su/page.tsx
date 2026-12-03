import type { Metadata } from "next";
import { Suspense } from "react";
import { Staff } from "@/components/management/staff";
import { PageSkeleton } from "@/components/ui/feedback";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.staff.title };

export default function StaffPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Staff />
    </Suspense>
  );
}
