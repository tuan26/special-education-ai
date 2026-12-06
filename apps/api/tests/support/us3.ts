import type { Kysely } from "kysely";
import { expect } from "vitest";
import type { DB } from "../../src/db/types.ts";
import type { TenantContext } from "../../src/modules/authz/index.ts";
import { insertGuardianRelationship } from "./consent-fixtures.ts";
import { insertStudent } from "./students-fixtures.ts";
import type { Browser } from "./http.ts";
import { newChild, type Us1World } from "./us1.ts";

/**
 * US3 helpers (Lane B, T068–T073). Synthetic data only ("GIẢ LẬP"). Children are created through the real API (so
 * the relationship is `unverified`, as in production) or with the admin connection when a test needs a specific state.
 */
export const ALL_PURPOSES = [
  "M1_EDUCATION_RECORD",
  "M2_HEALTH_RECORD",
  "M3_CHILD_PHOTO",
  "M4_GUARDIAN_ONLINE_SHARING",
  "M5_AI_PROCESSING",
] as const;

let seq = 0;

/** Creates a form version covering every purpose through the API (owner); returns its id. */
export async function createFormVersionApi(owner: Browser, label?: string): Promise<string> {
  seq += 1;
  const res = await owner.post("/api/v1/consent/form-versions", {
    versionLabel: label ?? `MAU-${Date.now().toString(36)}-${seq}`,
    bodyText: "MẪU — CHƯA DUYỆT PHÁP LÝ. Văn bản đồng ý giả lập (GIẢ LẬP).",
    purposeVersions: ALL_PURPOSES.map((code) => ({ code, version: 1 })),
    effectiveFrom: "2026-01-01",
  });
  expect(res.statusCode, res.body).toBe(201);
  return res.json().id as string;
}

/** A child created by the branch A manager through the API, with one UNVERIFIED relationship holding authority. */
export async function apiChildWithGuardian(w: Us1World, name: string): Promise<{ sid: string; rid: string }> {
  seq += 1;
  const m = await w.as("managerA");
  const res = await m.post(
    "/api/v1/students",
    newChild(w.org.branchA, {
      fullName: `${name} ${seq} (GIẢ LẬP)`,
      dateOfBirth: `2019-0${1 + (seq % 9)}-1${seq % 9}`,
      duplicateAcknowledged: true,
    }),
  );
  expect(res.statusCode, res.body).toBe(201);
  const sid = res.json().id as string;
  const g = await m.post(`/api/v1/students/${sid}/guardians`, {
    guardian: {
      fullName: `Mẹ của ${name} ${seq} (GIẢ LẬP)`,
      phone: `09${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
    },
    relationType: "mother",
    hasConsentAuthority: true,
    mayBeContacted: true,
    isPrimaryContact: true,
  });
  expect(g.statusCode, g.body).toBe(201);
  return { sid, rid: g.json().id as string };
}

/** A child (admin insert) with N verified relationships holding consent authority. */
export async function childWithVerified(
  admin: Kysely<DB>,
  w: Us1World,
  label: string,
  n = 1,
  opts: { branchId?: string; status?: "intake" | "active" } = {},
) {
  const sid = await insertStudent(admin, w.org, {
    label,
    status: opts.status ?? "intake",
    ...(opts.branchId ? { branchId: opts.branchId } : {}),
  });
  const rels: string[] = [];
  for (let i = 0; i < n; i++)
    rels.push(await insertGuardianRelationship(admin, w.org.orgId, sid, w.org.ownerUserId));
  return { sid, rels };
}

export const consentBody = (
  relationshipId: string,
  formVersionId: string,
  items: Partial<Record<(typeof ALL_PURPOSES)[number], "granted" | "refused">>,
) => ({
  relationshipId,
  formVersionId,
  method: "paper_signed",
  signedOn: "2026-12-01",
  items: Object.entries(items).map(([purpose, decision]) => ({ purpose, decision })),
});

export const verification = {
  method: "V1_IN_PERSON_ORIGINALS",
  evidenceTypes: ["birth_certificate", "guardian_id_document"],
};

/** Tenant context for direct service calls (fully authenticated, org-wide or branch scope). */
export const tctx = (
  orgId: string,
  userId: string,
  activeRole: TenantContext["activeRole"],
  branchId?: string,
): TenantContext =>
  ({
    userId,
    organizationId: orgId,
    activeRole,
    scopes: branchId ? [{ kind: "branch", branchId }] : [{ kind: "org" }],
    requestId: "us3-test",
    mfaVerified: true,
    recoveryReady: true,
    lastAuthAt: new Date(),
  }) as TenantContext;
