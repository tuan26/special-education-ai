import type { Metadata } from "next";
import { RolePicker } from "@/components/auth/role-picker";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.roleChooser.title };

export default function ChooseRolePage() {
  return (
    <>
      <h1 className="text-2xl font-bold">{vi.roleChooser.title}</h1>
      <p className="mt-1 mb-6 text-ink-muted">{vi.roleChooser.description}</p>
      <RolePicker />
    </>
  );
}
