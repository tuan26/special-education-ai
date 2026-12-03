import type { Metadata } from "next";
import { Organizations } from "@/components/platform/organizations";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.platform.title };

export default function PlatformHomePage() {
  return <Organizations />;
}
