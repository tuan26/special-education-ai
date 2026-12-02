"use client";

import { useState } from "react";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, ErrorState, PageSkeleton } from "@/components/ui/feedback";
import { api } from "@/lib/api/instance";
import { formatDateTime } from "@/lib/format";
import { toApiError } from "@/lib/forms";
import { securityEventText } from "@/lib/security-events";
import { useLoader } from "@/lib/use-loader";
import { format, vi } from "@/messages/vi";
import { ProfileSection } from "./section";

const t = vi.securityNotifications;
const Notification = z.object({
  id: z.string(),
  eventType: z.string(),
  createdAt: z.string(),
  readAt: z.string().nullable(),
});
type Notification = z.infer<typeof Notification>;
const NotificationPage = z.object({ items: z.array(Notification), nextCursor: z.string().nullable() });
const PAGE = 20;

/** Security notifications (FR-021): plain sentences, newest first, mark as read. */
export function NotificationsSection() {
  const page = useLoader(() =>
    api.get("/me/security-notifications", { query: { limit: PAGE }, schema: NotificationPage }),
  );
  const [error, setError] = useState<string | null>(null);
  const [marking, setMarking] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  async function markRead(n: Notification) {
    setMarking(n.id);
    setError(null);
    try {
      await api.post(`/me/security-notifications/${encodeURIComponent(n.id)}/read`);
      const readAt = new Date().toISOString();
      page.setData((d) => ({ ...d, items: d.items.map((i) => (i.id === n.id ? { ...i, readAt } : i)) }));
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setMarking(null);
    }
  }

  async function loadMore() {
    if (page.state.status !== "ready" || !page.state.data.nextCursor) return;
    setLoadingMore(true);
    setError(null);
    try {
      const next = await api.get("/me/security-notifications", {
        query: { limit: PAGE, cursor: page.state.data.nextCursor },
        schema: NotificationPage,
      });
      page.setData((d) => ({ items: [...d.items, ...next.items], nextCursor: next.nextCursor }));
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <ProfileSection id="security-notifications" title={t.title} description={t.description}>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {page.state.status === "loading" ? <PageSkeleton /> : null}
      {page.state.status === "error" ? <ErrorState body={page.state.message} onRetry={page.retry} /> : null}
      {page.state.status === "ready" && page.state.data.items.length === 0 ? (
        <p className="text-ink-muted">{t.empty}</p>
      ) : null}
      {page.state.status === "ready" && page.state.data.items.length > 0 ? (
        <>
          <ul className="flex flex-col gap-2">
            {page.state.data.items.map((n) => {
              const text = securityEventText(n.eventType);
              const unread = n.readAt === null;
              return (
                <li
                  key={n.id}
                  className={
                    unread
                      ? "flex flex-wrap items-center justify-between gap-3 rounded-control border border-info/40 bg-info-soft px-4 py-3"
                      : "flex flex-wrap items-center justify-between gap-3 rounded-control border border-line px-4 py-3"
                  }
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className={unread ? "font-semibold" : undefined}>{text}</p>
                    <p className="text-sm text-ink-muted">{formatDateTime(n.createdAt)}</p>
                    {unread ? (
                      <span>
                        <Badge tone="info">{t.unread}</Badge>
                      </span>
                    ) : null}
                  </div>
                  {unread ? (
                    <Button
                      variant="secondary"
                      onClick={() => void markRead(n)}
                      loading={marking === n.id}
                      aria-label={format(t.markReadLabel, { text })}
                    >
                      {t.markRead}
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-ink-muted">{t.notYou}</p>
          {page.state.data.nextCursor ? (
            <Button
              variant="secondary"
              className="sm:self-start"
              onClick={() => void loadMore()}
              loading={loadingMore}
              loadingText={vi.common.loading}
            >
              {t.loadMore}
            </Button>
          ) : null}
        </>
      ) : null}
    </ProfileSection>
  );
}
