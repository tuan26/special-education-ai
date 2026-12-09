"use client";

import { StudentAccessResponse } from "@sea/contracts";
import { useEffect } from "react";
import { api } from "../api/instance";
import { deviceDrafts, type OfflineDrafts } from "./drafts";

export type StudentAccess = { accessibleStudentIds: string[]; revokedSince: string[] };

/**
 * Access-loss erasure (T056, FR-073, R2-16): when the device holds drafts about children, asks
 * `GET /me/student-access?since=<oldest draft>` and erases the drafts of children no longer reachable. Offline or on
 * any error nothing is erased here (the 7-day limit still applies); returns the erased child IDs.
 */
export async function reconcileDrafts(
  store: OfflineDrafts,
  userId: string,
  fetchAccess: (since: string) => Promise<StudentAccess>,
): Promise<string[]> {
  const about = (await store.list(userId)).filter((d) => d.studentId);
  if (!about.length) return [];
  const since = about.map((d) => d.savedAt).sort()[0]!;
  let access: StudentAccess;
  try {
    access = await fetchAccess(since);
  } catch {
    return [];
  }
  return store.reconcileAccess(userId, access);
}

export const fetchStudentAccess = (since: string) =>
  api.get(`/me/student-access?since=${encodeURIComponent(since)}`, { schema: StudentAccessResponse });

/** Runs the account claim + reconciliation when the session (user or active role) changes and when the device comes back online. */
export function useOfflineDraftsGuard(userId: string, activeRole: string | null): void {
  useEffect(() => {
    const store = deviceDrafts();
    if (!store) return;
    // T201: drafts of another account that used this device are erased first (account switch), then access loss.
    const run = () =>
      void store
        .claimDevice(userId)
        .then(() => reconcileDrafts(store, userId, fetchStudentAccess))
        .catch(() => undefined);
    run();
    window.addEventListener("online", run);
    return () => window.removeEventListener("online", run);
  }, [userId, activeRole]);
}

/** Renders nothing; mounted once inside the signed-in shell. */
export function OfflineDraftsGuard({ userId, activeRole }: { userId: string; activeRole: string | null }) {
  useOfflineDraftsGuard(userId, activeRole);
  return null;
}
