import type { ReactNode } from "react";
import { SessionGate } from "@/components/shell/session-gate";

export default function AppLayout({ children }: { children: ReactNode }) {
  return <SessionGate area="app">{children}</SessionGate>;
}
