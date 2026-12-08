import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  MERGE_PREVIEW_TTL_MS,
  signMergePreview,
  verifyMergePreview,
  type MergePreviewGrant,
} from "../../../src/modules/students/core/merge-token.ts";

// T195 (FR-006a): the preview token is bound to the person, both profiles and the plan fingerprint, expires after
// 15 minutes and cannot be altered or re-signed with another key.
const KEY = "k".repeat(40);
const now = new Date("2026-12-08T03:00:00Z");
const grant: MergePreviewGrant = {
  o: "00000000-0000-0000-0000-00000000000a",
  u: "00000000-0000-0000-0000-00000000000b",
  s: "00000000-0000-0000-0000-00000000000c",
  t: "00000000-0000-0000-0000-00000000000d",
  f: "fingerprint",
  c: ["full_name"],
  fill: ["preferred_name"],
  exp: now.getTime() + MERGE_PREVIEW_TTL_MS,
};

describe("merge preview token", () => {
  it("round-trips while valid", () => {
    expect(verifyMergePreview(KEY, signMergePreview(KEY, grant), now)).toEqual(grant);
  });
  it("expires after 15 minutes", () => {
    const t = signMergePreview(KEY, grant);
    expect(verifyMergePreview(KEY, t, new Date(grant.exp + 1))).toBeNull();
  });
  it("rejects a changed payload, another key, or a malformed token", () => {
    const t = signMergePreview(KEY, grant);
    const [, sig] = t.split(".");
    const tampered = `${Buffer.from(JSON.stringify({ ...grant, f: "other" })).toString("base64url")}.${sig}`;
    expect(verifyMergePreview(KEY, tampered, now)).toBeNull();
    expect(verifyMergePreview("x".repeat(40), t, now)).toBeNull();
    expect(verifyMergePreview(KEY, "abc", now)).toBeNull();
    expect(verifyMergePreview(KEY, `${t}.extra`, now)).toBeNull();
  });
  it("is not the file-link format (domain label in the MAC)", () => {
    const t = signMergePreview(KEY, grant);
    const [payload, sig] = t.split(".");
    // A plain HMAC of the payload (file-link scheme) does not verify as a merge token.
    const plain = createHmac("sha256", KEY).update(payload!).digest("base64url");
    expect(plain).not.toBe(sig);
  });
});
