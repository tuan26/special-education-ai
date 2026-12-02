"use client";

import type { OrgRole } from "@sea/contracts";
import { Repeat } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { ROUTES } from "@/lib/auth/routing";
import { menuFor, splitForBottomBar, type NavItem } from "@/lib/navigation";
import { vi } from "@/messages/vi";
import { NavIcon } from "./nav-icon";
import { OfflineBanner } from "./offline-banner";

const isActive = (pathname: string, href: string) =>
  href === "/" ? pathname === "/" : pathname.startsWith(href);

/**
 * Role-aware shell (T037, FR-036, U2, U9): bottom bar on phones/tablets (< 1024 px), left sidebar on desktop.
 */
export function AppShell({
  role,
  enabledModules,
  permissions,
  userName,
  orgName,
  canSwitchRole,
  children,
}: {
  role: OrgRole | null;
  enabledModules: readonly string[];
  permissions: readonly string[];
  userName: string;
  orgName: string | null;
  canSwitchRole: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const items: NavItem[] = role ? menuFor(role, enabledModules, permissions) : [];
  const { bar } = splitForBottomBar(items);

  return (
    <div className="min-h-dvh lg:flex">
      <a
        href="#main"
        className="sr-only z-50 rounded-control bg-surface p-3 focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        {vi.app.skipToContent}
      </a>

      <aside className="hidden w-64 shrink-0 flex-col border-r border-line bg-surface lg:flex">
        <div className="px-6 py-5">
          <p className="text-lg font-bold text-brand">{vi.app.name}</p>
          {orgName ? <p className="text-sm font-medium break-words">{orgName}</p> : null}
          {role ? <p className="text-sm text-ink-muted">{vi.roles[role]}</p> : null}
        </div>
        <nav aria-label={vi.nav.mainLabel} className="flex flex-col gap-1 px-3">
          {items.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              aria-current={isActive(pathname, item.href) ? "page" : undefined}
              className={cn(
                "flex min-h-12 items-center gap-3 rounded-control px-3 font-medium text-ink hover:bg-canvas",
                isActive(pathname, item.href) && "bg-brand-soft text-brand",
              )}
            >
              <NavIcon name={item.icon} className="size-5" />
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>

      <div className="flex min-h-dvh flex-1 flex-col">
        <OfflineBanner />
        <header className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2 lg:px-8">
          <p className="shrink-0 font-bold text-brand lg:hidden">{vi.app.shortName}</p>
          <div className="flex min-w-0 items-center gap-2 lg:ml-auto">
            <div className="flex min-w-0 flex-col text-right">
              <p className="truncate text-sm font-medium">{userName}</p>
              {role ? <p className="truncate text-xs text-ink-muted">{vi.roles[role]}</p> : null}
            </div>
            {canSwitchRole ? (
              <Link
                href={ROUTES.chooseRole}
                className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center gap-2 rounded-control border border-line-strong px-3 text-sm font-semibold text-ink hover:bg-canvas"
              >
                <Repeat className="size-5" aria-hidden />
                <span className="sr-only sm:not-sr-only">{vi.shell.switchRole}</span>
              </Link>
            ) : null}
          </div>
        </header>
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-4xl flex-1 px-4 pb-28 pt-6 lg:px-8 lg:pb-10"
        >
          {children}
        </main>
      </div>

      {bar.length > 1 ? (
        <nav
          aria-label={vi.nav.mainLabel}
          className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] shadow-nav lg:hidden"
        >
          <ul className="mx-auto flex max-w-lg">
            {bar.map((item) => (
              <li key={item.key} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={isActive(pathname, item.href) ? "page" : undefined}
                  className={cn(
                    "flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-xs font-medium text-ink-muted",
                    isActive(pathname, item.href) && "text-brand",
                    item.primary && "text-brand",
                  )}
                >
                  <NavIcon name={item.icon} className={cn("size-6", item.primary && "size-8")} />
                  {item.shortLabel ?? item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </div>
  );
}
