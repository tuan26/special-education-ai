import type { Metadata } from "next";
import { SelfRecovery } from "@/components/auth/self-recovery";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.selfRecovery.title };

export default function SelfRecoveryPage() {
  return (
    <>
      <h1 className="text-2xl font-bold">{vi.selfRecovery.title}</h1>
      <p className="mt-1 mb-6 text-ink-muted">{vi.selfRecovery.description}</p>
      <SelfRecovery />
    </>
  );
}
