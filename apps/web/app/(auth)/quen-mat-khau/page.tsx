import type { Metadata } from "next";
import { ForgotForm } from "@/components/auth/forgot-form";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.auth.forgot.title };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-2xl font-bold">{vi.auth.forgot.title}</h1>
      <p className="mt-1 mb-6 text-ink-muted">{vi.auth.forgot.description}</p>
      <ForgotForm />
    </>
  );
}
