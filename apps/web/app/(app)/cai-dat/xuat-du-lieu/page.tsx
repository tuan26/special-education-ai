import type { Metadata } from "next";
import { Exports } from "@/components/management/exports";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.exports.title };

export default function Page() {
  return <Exports />;
}
