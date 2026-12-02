import type { Metadata } from "next";
import { Settings } from "@/components/management/settings";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.settings.title };

export default function Page() {
  return <Settings />;
}
