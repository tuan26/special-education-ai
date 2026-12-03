import type { ReactNode } from "react";
import { SessionGate } from "@/components/shell/session-gate";

/** Platform-admin area: only rendered in the platform context (POST /session/context { platform: true }). */
export default function PlatformLayout({ children }: { children: ReactNode }) {
  return <SessionGate area="platform">{children}</SessionGate>;
}
