import type { Metadata } from "next";
import { AuditLog } from "@/components/management/audit-log";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.audit.title };

export default function Page() {
  return <AuditLog />;
}
