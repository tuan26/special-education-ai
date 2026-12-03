"use client";

import { Building2, Repeat, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Alert } from "@/components/ui/feedback";
import { ROUTES } from "@/lib/auth/routing";
import { cn } from "@/lib/cn";
import { vi } from "@/messages/vi";
import { OfflineBanner } from "./offline-banner";

/** Shell for the platform-admin context: separate look, persistent notice that child data is out of reach. */
export function PlatformShell({
  userName,
  canSwitchRole,
  children,
}: {
  userName: string;
  canSwitchRole: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const links = [
    { href: ROUTES.platformHome, label: vi.nav.platform.organizations, icon: Building2 },
    { href: ROUTES.profile, label: vi.nav.profile, icon: User },
  ];
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-50 rounded-control bg-surface p-3 focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        {vi.app.skipToContent}
      </a>
      <OfflineBanner />
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-2 lg:px-8">
          <div className="min-w-0">
            <p className="font-bold text-brand">{vi.app.shortName}</p>
            <p className="text-sm text-ink-muted">{vi.nav.platform.areaTitle}</p>
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <p className="truncate text-sm font-medium">{userName}</p>
            {canSwitchRole ? (
              <Link
                href={ROUTES.chooseRole}
                className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center gap-2 rounded-control border border-line-strong px-3 text-sm font-semibold hover:bg-canvas"
              >
                <Repeat className="size-5" aria-hidden />
                <span className="sr-only sm:not-sr-only">{vi.shell.switchRole}</span>
              </Link>
            ) : null}
          </div>
        </div>
        <nav aria-label={vi.nav.mainLabel} className="mx-auto max-w-5xl px-2 lg:px-6">
          <ul className="flex">
            {links.map(({ href, label, icon: Icon }) => {
              const active = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-12 items-center gap-2 border-b-2 border-transparent px-3 font-medium text-ink-muted hover:text-ink",
                      active && "border-brand text-brand",
                    )}
                  >
                    <Icon className="size-5" aria-hidden />
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-4 pb-10 pt-6 lg:px-8">
        <Alert tone="info" className="mb-6">
          {vi.nav.platform.contextNotice}
        </Alert>
        {children}
      </main>
    </div>
  );
}
