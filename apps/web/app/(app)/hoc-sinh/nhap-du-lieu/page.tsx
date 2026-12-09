import type { Metadata } from "next";
import { ImportFlow } from "@/components/students/import/import-flow";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.students.import.title };

export default function ImportStudentsPage() {
  return <ImportFlow />;
}
