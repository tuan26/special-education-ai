import type { ReactNode } from "react";
import { vi } from "@/messages/vi";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="mb-6 text-center">
        <p className="text-2xl font-bold text-brand">{vi.app.name}</p>
        <p className="mt-1 text-ink-muted">{vi.auth.layoutTagline}</p>
      </div>
      <main id="main" className="w-full max-w-md rounded-card bg-surface p-6 shadow-card sm:p-8">
        {children}
      </main>
    </div>
  );
}
