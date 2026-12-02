import type { Metadata } from "next";
import { AddPerson } from "@/components/management/add-person";
import { vi } from "@/messages/vi";

export const metadata: Metadata = { title: vi.addPerson.title };

export default function Page() {
  return <AddPerson />;
}
