import type { Metadata } from "next";
import { Suspense } from "react";
import { StudentList } from "@/components/students/student-list";
import { PageSkeleton } from "@/components/ui/feedback";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.students.title };

export default function StudentsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StudentList />
    </Suspense>
  );
}
