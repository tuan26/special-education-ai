import type { Metadata } from "next";
import { Branches } from "@/components/management/branches";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.branches.title };

export default function Page() {
  return <Branches />;
}
