import type { Metadata } from "next";
import { MemberDetail } from "@/components/management/member-detail";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.staff.title };

export default async function MemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MemberDetail id={id} />;
}
