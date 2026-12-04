import type { Metadata } from "next";
import { Suspense } from "react";
import { StudentDetailView } from "@/components/students/student-detail";
import { PageSkeleton } from "@/components/ui/feedback";
import { vi } from "@/messages/vi";

// The child's name is never put in the page title (shared screens, browser history).
export const metadata: Metadata = { title: vi.students.title };

export default async function StudentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StudentDetailView studentId={id} />
    </Suspense>
  );
}
