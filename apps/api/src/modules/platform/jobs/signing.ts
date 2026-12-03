import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * HMAC signing of job envelopes (FR-022b, research R-12). Keys are versioned for rotation (FR-035b).
 * The signature binds job name, organization, actor, idempotency key and the payload hash, so a payload
 * edited in the queue tables (even to another organization the actor belongs to) is rejected.
 */
export interface JobKeyRing {
  current: string; // key id, e.g. "v1"
  keys: Record<string, string>;
}

export interface SignedFields {
  name: string;
  organizationId: string | null;
  actor: { kind: "user" | "system"; id: string } | null;
  idempotencyKey: string;
  payload: unknown;
  /** 002 R2-03: role of the creating user. Absent in 001 envelopes, which keep their original signature. */
  activeRole?: string | null;
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
}

function material(f: SignedFields): string {
  const payloadHash = createHash("sha256").update(canonical(f.payload)).digest("hex");
  const actor = f.actor ? `${f.actor.kind}:${f.actor.id}` : "-";
  const parts = [f.name, f.organizationId ?? "-", actor, f.idempotencyKey, payloadHash];
  // Appended only when present, so envelopes signed before 002 still verify; adding, removing or changing
  // the role of a signed envelope changes the material and fails verification.
  if (f.activeRole) parts.push(`role:${f.activeRole}`);
  return parts.join("|");
}

export function signEnvelope(ring: JobKeyRing, f: SignedFields): { kid: string; sig: string } {
  const key = ring.keys[ring.current];
  if (!key) throw new Error("job signing key missing");
  return { kid: ring.current, sig: createHmac("sha256", key).update(material(f)).digest("base64url") };
}

export function verifyEnvelope(ring: JobKeyRing, f: SignedFields, kid: string, sig: string): boolean {
  const key = ring.keys[kid];
  if (!key) return false;
  const expected = Buffer.from(createHmac("sha256", key).update(material(f)).digest("base64url"));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
