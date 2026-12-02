"use client";

import { WifiOff } from "lucide-react";
import { useSyncExternalStore } from "react";
import { vi } from "@/messages/vi";

const subscribe = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

/** Small banner while the device is offline (ux-design.md §2.1, U10). */
export function OfflineBanner() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-warning-soft px-4 py-2 text-sm font-medium text-warning"
    >
      <WifiOff className="size-4" aria-hidden />
      {vi.offline.banner}
    </div>
  );
}
