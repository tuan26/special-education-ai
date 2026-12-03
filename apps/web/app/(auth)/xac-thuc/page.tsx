import type { Metadata } from "next";
import { MfaVerifyForm } from "@/components/auth/mfa-verify-form";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.auth.mfa.title };

export default function MfaVerifyPage() {
  return (
    <>
      <h1 className="text-2xl font-bold">{vi.auth.mfa.title}</h1>
      <p className="mt-1 mb-6 text-ink-muted">{vi.auth.mfa.description}</p>
      <MfaVerifyForm />
    </>
  );
}
