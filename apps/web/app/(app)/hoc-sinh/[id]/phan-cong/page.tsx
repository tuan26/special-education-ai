import type { Metadata } from "next";
import { AssignmentsScreen } from "@/components/students/assignments/assignments";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.students.assignments.title };

export default async function AssignmentsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AssignmentsScreen studentId={id} />;
}
