import type { Metadata } from "next";
import { DemoPicker } from "@/components/students/demo-picker";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.students.demo.title };

export default function StudentDemoPage() {
  return <DemoPicker />;
}
