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

/** Verifies the relationship and records M1–M3 through the real intake endpoint (form version of the seed org). */
export async function verifyAndConsent(page: Page, studentId: string, formVersionId: string) {
  const rels = JSON.parse(
    (await apiFromPage(page, "GET", `/api/v1/students/${studentId}/guardians`)).body,
  ) as {
    id: string;
  }[];
  const r = await apiFromPage(page, "POST", `/api/v1/students/${studentId}/intake/verify-and-consent`, {
    relationshipId: rels[0]!.id,
    verification: {
      method: "V1_IN_PERSON_ORIGINALS",
      evidenceTypes: ["birth_certificate", "guardian_id_document"],
    },
    consent: {
      formVersionId,
      method: "paper_signed",
      signedOn: "2026-12-01",
      items: ["M1_EDUCATION_RECORD", "M2_HEALTH_RECORD", "M3_CHILD_PHOTO"].map((purpose) => ({
        purpose,
        decision: "granted",
      })),
    },
  });
  if (r.status !== 201) throw new Error(`intake ${r.status} ${r.body}`);
}

export async function assignStaff(page: Page, studentId: string, membershipId: string, careRole: string) {
  const r = await apiFromPage(page, "POST", `/api/v1/students/${studentId}/assignments`, {
    membershipId,
    careRole,
    startsOn: "2026-12-01",
  });
  if (r.status !== 201) throw new Error(`assign ${r.status} ${r.body}`);
}
