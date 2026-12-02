"use client";

import { Laptop } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert, ErrorState, PageSkeleton } from "@/components/ui/feedback";
import { api } from "@/lib/api/instance";
import { formatDateTime } from "@/lib/format";
import { toApiError } from "@/lib/forms";
import { useLoader } from "@/lib/use-loader";
import { format, vi } from "@/messages/vi";
import { ProfileSection } from "./section";

const t = vi.sessionsSettings;
const OwnSession = z.object({
  id: z.string(),
  deviceSummary: z.string().nullable(),
  lastSeenAt: z.string(),
  createdAt: z.string(),
  rememberDevice: z.boolean(),
  current: z.boolean(),
});
type OwnSession = z.infer<typeof OwnSession>;

const deviceName = (s: OwnSession) => s.deviceSummary?.trim() || t.unknownDevice;

/** Signed-in devices: "Thiết bị này" first; sign out one other device or all others (FR-019). */
export function SessionsSection() {
  const sessions = useLoader(async () => {
    const list = await api.get("/me/sessions", { schema: z.array(OwnSession) });
    return [...list].sort((a, b) => Number(b.current) - Number(a.current));
  });
  const [target, setTarget] = useState<OwnSession | "others" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function confirm() {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      if (target === "others") await api.delete("/me/sessions", { query: { others: "true" } });
      else await api.delete(`/me/sessions/${encodeURIComponent(target.id)}`);
      setNotice(target === "others" ? t.signedOutOthers : t.signedOut);
      setTarget(null);
      await sessions.reload();
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  const list = sessions.state.status === "ready" ? sessions.state.data : [];
  const others = list.filter((s) => !s.current);

  return (
    <ProfileSection id="sessions" title={t.title} description={t.description}>
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {sessions.state.status === "loading" ? <PageSkeleton /> : null}
      {sessions.state.status === "error" ? (
        <ErrorState body={sessions.state.message} onRetry={sessions.retry} />
      ) : null}
      {sessions.state.status === "ready" ? (
        <>
          <ul className="flex flex-col gap-2">
            {list.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line px-4 py-3"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <Laptop className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="font-medium break-words">{deviceName(s)}</p>
                    <p className="text-sm text-ink-muted">
                      {format(t.lastSeen, { date: formatDateTime(s.lastSeenAt) })}
                    </p>
                    <span className="flex flex-wrap gap-1.5">
                      {s.current ? <Badge tone="brand">{t.thisDevice}</Badge> : null}
                      {s.rememberDevice ? <Badge>{t.remembered}</Badge> : null}
                    </span>
                  </div>
                </div>
                {!s.current ? (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setError(null);
                      setNotice(null);
                      setTarget(s);
                    }}
                    aria-label={format(t.signOutLabel, { device: deviceName(s) })}
                  >
                    {t.signOut}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {others.length === 0 ? (
            <p className="text-sm text-ink-muted">{t.onlyThis}</p>
          ) : (
            <Button
              variant="secondary"
              className="sm:self-start"
              onClick={() => {
                setError(null);
                setNotice(null);
                setTarget("others");
              }}
            >
              {t.signOutOthers}
            </Button>
          )}
        </>
      ) : null}
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(o) => (o ? undefined : setTarget(null))}
        title={target === "others" ? t.signOutOthersTitle : t.signOutTitle}
        description={
          target === "others"
            ? t.signOutOthersBody
            : format(t.signOutBody, { device: target ? deviceName(target) : "" })
        }
        confirmLabel={target === "others" ? t.signOutOthers : t.signOut}
        busyLabel={vi.shell.loggingOut}
        variant="danger"
        busy={busy}
        error={error}
        onConfirm={() => void confirm()}
      />
    </ProfileSection>
  );
}
