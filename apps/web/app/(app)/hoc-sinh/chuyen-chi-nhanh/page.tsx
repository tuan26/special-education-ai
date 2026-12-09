import type { Metadata } from "next";
import { TransfersScreen } from "@/components/students/transfers/transfers";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.students.transfer.title };

export default function TransfersPage() {
  return <TransfersScreen />;
}
