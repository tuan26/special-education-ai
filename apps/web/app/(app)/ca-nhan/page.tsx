"use client";

import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useCurrentSession } from "@/components/shell/session-gate";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { ApiError } from "@/lib/api/errors";
import { api } from "@/lib/api/instance";
import { vi } from "@/messages/vi";

/** Profile: roles and sign-out (ux-design.md §2.5). Security settings arrive with US5. */
export default function ProfilePage() {
  const { session } = useCurrentSession();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function logout() {
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/logout");
      router.replace("/dang-nhap?da-dang-xuat=1");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : vi.apiErrors.unknown);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{vi.profile.title}</h1>
        <p className="text-ink-muted">{vi.profile.description}</p>
      </div>

      <section aria-labelledby="roles" className="rounded-card bg-surface p-5 shadow-card">
        <h2 id="roles" className="mb-3 text-lg font-semibold">
          {vi.profile.rolesSection}
        </h2>
        {session.roles.length === 0 ? (
          <p className="text-ink-muted">{session.mfaPending ? vi.auth.mfa.setupRequired : vi.noOrg.body}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {session.roles.map((r) => (
              <li
                key={`${r.orgId}-${r.role}-${r.branchId ?? "org"}`}
                className="rounded-control border border-line px-4 py-3"
              >
                {vi.roles[r.role]}
              </li>
            ))}
          </ul>
        )}
      </section>

      {error ? <Alert tone="danger">{error}</Alert> : null}

      <AlertDialog.Root>
        <AlertDialog.Trigger asChild>
          <Button variant="secondary" block className="sm:w-auto">
            {vi.shell.logout}
          </Button>
        </AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
          <AlertDialog.Content className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-card bg-surface p-6 shadow-card sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:-translate-x-1/2 sm:-translate-y-1/2">
            <AlertDialog.Title className="text-lg font-semibold">
              {vi.shell.logoutConfirmTitle}
            </AlertDialog.Title>
            <AlertDialog.Description className="mt-2 text-ink-muted">
              {vi.shell.logoutConfirmBody}
            </AlertDialog.Description>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <AlertDialog.Cancel asChild>
                <Button variant="secondary">{vi.common.cancel}</Button>
              </AlertDialog.Cancel>
              <Button onClick={logout} loading={busy} loadingText={vi.shell.loggingOut}>
                {vi.shell.logout}
              </Button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  );
}
