"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/instance";
import { ROUTES } from "@/lib/auth/routing";
import { clearDeviceDrafts } from "@/lib/offline/drafts";
import { vi } from "@/messages/vi";

/** Way out of a half-finished sign-in (MFA steps): ends the session and returns to login. */
export function SignOutLink() {
  const [busy, setBusy] = useState(false);
  async function signOut() {
    setBusy(true);
    await api.post("/auth/logout").catch(() => undefined);
    await clearDeviceDrafts(); // FR-073: offline drafts never outlive the session
    window.location.assign(`${ROUTES.login}?da-dang-xuat=1`);
  }
  return (
    <Button
      type="button"
      variant="ghost"
      block
      onClick={signOut}
      loading={busy}
      loadingText={vi.shell.loggingOut}
    >
      {vi.auth.mfa.signOut}
    </Button>
  );
}
