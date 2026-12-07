import type { Page } from "@playwright/test";

/** Calls the real API from the page's own session (cookies + CSRF header, exactly like the web client). */
export async function apiFromPage(page: Page, method: string, url: string, body?: unknown) {
  return page.evaluate(
    async ({ method, url, body }) => {
      const csrf = document.cookie.match(/__Host-csrf=([^;]+)/)?.[1] ?? "";
      const r = await fetch(url, {
        method,
        headers: { "content-type": "application/json", "x-csrf-token": decodeURIComponent(csrf) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: r.status, body: await r.text() };
    },
    { method, url, body },
  );
}

/** A fresh synthetic child in "Cơ sở Hoàn Kiếm" with one UNVERIFIED guardian holding consent authority. */
export async function childWithGuardian(page: Page, branchId: string, label: string) {
  const s = await apiFromPage(page, "POST", "/api/v1/students", {
    fullName: `${label} (GIẢ LẬP)`,
    dateOfBirth: "2021-06-09",
    dobPrecision: "day",
    branchId,
    startsOn: "2026-12-01",
    duplicateAcknowledged: true,
  });
  if (s.status !== 201) throw new Error(`create child ${s.status} ${s.body}`);
  const studentId = (JSON.parse(s.body) as { id: string }).id;
  const g = await apiFromPage(page, "POST", `/api/v1/students/${studentId}/guardians`, {
    guardian: { fullName: `Mẹ của ${label} (GIẢ LẬP)`, phone: `0900${String(Date.now()).slice(-6)}` },
    relationType: "mother",
    hasConsentAuthority: true,
    mayBeContacted: true,
    isPrimaryContact: true,
  });
  if (g.status !== 201) throw new Error(`guardian ${g.status} ${g.body}`);
  return studentId;
}
