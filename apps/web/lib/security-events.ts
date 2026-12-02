import { vi } from "@/messages/vi";

/** Short Vietnamese sentence for a security notification event type; unknown types get a generic sentence. */
export function securityEventText(eventType: string): string {
  const map = vi.securityEvents as Record<string, string>;
  return Object.hasOwn(map, eventType) ? map[eventType]! : vi.securityEvents.unknown;
}
