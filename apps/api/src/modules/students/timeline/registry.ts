/**
 * Shared timeline event-type registry (T033, FR-045, contracts/internal-interfaces.md §2).
 * Each feature registers its types once at startup; an event of an unregistered type cannot be appended.
 * A timeline summary never carries S3 content, so S3 (and P0) cannot be registered (FR-049, data-model §2.9).
 */
export type TimelineSensitivity = "S0" | "S1" | "S2" | "S2F" | "S3M";
const SENSITIVITIES: readonly string[] = ["S0", "S1", "S2", "S2F", "S3M"];

export interface TimelineEventTypeDef {
  /** `<feature>.<noun>.<verb>`, e.g. `student.enrollment.status_changed`. */
  type: string;
  /** Owning feature number, e.g. "002". */
  ownerFeature: string;
  sensitivity: TimelineSensitivity;
  /** Key of the fixed summary template on the client (no free text is stored). */
  summaryKey: string;
  /** Names of the only parameters an event may carry (codes/IDs, never free text of S3). */
  allowedParams: readonly string[];
}

const TYPE_RE = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;
const KEY_RE = /^[a-z][a-z0-9_.]{2,80}$/;
const PARAM_RE = /^[a-z][a-zA-Z0-9]{0,39}$/;
const types = new Map<string, TimelineEventTypeDef>();

export function registerTimelineEventType(def: TimelineEventTypeDef): void {
  if (!TYPE_RE.test(def.type)) throw new Error(`invalid timeline type ${def.type}`);
  if (!/^[0-9]{3}$/.test(def.ownerFeature)) throw new Error(`invalid owner feature for ${def.type}`);
  if (!SENSITIVITIES.includes(def.sensitivity))
    throw new Error(`timeline type ${def.type}: sensitivity ${def.sensitivity} not allowed`);
  if (!KEY_RE.test(def.summaryKey)) throw new Error(`invalid summary key for ${def.type}`);
  if (def.allowedParams.some((p) => !PARAM_RE.test(p)))
    throw new Error(`invalid parameter name for ${def.type}`);
  const existing = types.get(def.type);
  if (existing && (existing.sensitivity !== def.sensitivity || existing.ownerFeature !== def.ownerFeature))
    throw new Error(`timeline type ${def.type} already registered differently`);
  types.set(def.type, Object.freeze({ ...def, allowedParams: Object.freeze([...def.allowedParams]) }));
}

export function getTimelineEventType(type: string): TimelineEventTypeDef | undefined {
  return types.get(type);
}

export function listTimelineEventTypes(): TimelineEventTypeDef[] {
  return [...types.values()];
}
