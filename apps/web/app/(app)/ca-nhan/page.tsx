"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AccountSection } from "@/components/profile/account-section";
import { MfaSection } from "@/components/profile/mfa-section";
import { NotificationsSection } from "@/components/profile/notifications-section";
import { PasswordChange } from "@/components/profile/password-section";
import { RolesSection } from "@/components/profile/roles-section";
import { ProfileSection } from "@/components/profile/section";
import { SessionsSection } from "@/components/profile/sessions-section";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { api } from "@/lib/api/instance";
import { toApiError } from "@/lib/forms";
import { vi } from "@/messages/vi";

/** Profile (ux-design.md §2.5): account, roles, security (password, 2FA, sessions, notifications), sign-out. */
export default function ProfilePage() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function logout() {
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/logout");
      router.replace("/dang-nhap?da-dang-xuat=1");
    } catch (e) {
      setError(toApiError(e).message);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{vi.profile.title}</h1>
        <p className="text-ink-muted">{vi.profile.description}</p>
      </div>

      <AccountSection />
      <RolesSection />
      <ProfileSection id="security" title={vi.profile.securitySection}>
        <PasswordChange />
        <hr className="border-line" />
        <MfaSection />
      </ProfileSection>
      <SessionsSection />
      <NotificationsSection />

      <Button variant="secondary" block className="sm:w-auto sm:self-start" onClick={() => setOpen(true)}>
        {vi.shell.logout}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={vi.shell.logoutConfirmTitle}
        description={vi.shell.logoutConfirmBody}
        confirmLabel={vi.shell.logout}
        busyLabel={vi.shell.loggingOut}
        busy={busy}
        error={error}
        onConfirm={() => void logout()}
      />
    </div>
  );
}
