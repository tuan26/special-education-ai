import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.auth.login.title };

export default function LoginPage() {
  return (
    <>
      <h1 className="text-2xl font-bold">{vi.auth.login.title}</h1>
      <p className="mt-1 mb-6 text-ink-muted">{vi.auth.login.description}</p>
      <Suspense>
        <LoginForm />
      </Suspense>
    </>
  );
}
