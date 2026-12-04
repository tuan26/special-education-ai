import type { Metadata } from "next";
import { CreateWizard } from "@/components/students/create-wizard/create-wizard";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.students.create.title };

export default function CreateStudentPage() {
  return <CreateWizard />;
}
