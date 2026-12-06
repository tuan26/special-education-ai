import type { Metadata } from "next";
import { DataRequestRegister } from "@/components/students/consent/data-requests";
import { viConsent } from "@/messages/vi-consent";

export const metadata: Metadata = { title: viConsent.dsr.title };

/** "Sổ yêu cầu dữ liệu" (T083, FR-018a). Access is decided by the API (`dsr.record`); others get the error state. */
export default function DataRequestsPage() {
  return <DataRequestRegister />;
}
