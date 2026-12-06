"use client";

import type { StudentTab } from "@/lib/students/types";
import { DevelopmentTab } from "./development-tab";
import { DocumentsTab } from "./documents-tab";
import { ExternalRecordsTab } from "./external-records-tab";
import { HistoryTab } from "./history-tab";
import { StrengthsTab } from "./strengths-tab";

/**
 * Lane C tabs of the child page (T097, T098, T111, T112, T141). Only tabs the server listed in `tabs` are rendered by
 * the page; role permissions here only hide buttons — every action is checked again by the API (per child, 404).
 */
export function RecordsTab({
  tab,
  studentId,
  permissions,
}: {
  tab: StudentTab;
  studentId: string;
  permissions: readonly string[];
}) {
  const can = (a: string) => permissions.includes(a);
  switch (tab) {
    case "external_records":
      return <ExternalRecordsTab studentId={studentId} />;
    case "documents":
      return (
        <DocumentsTab
          studentId={studentId}
          canUpload={can("document.upload")}
          canDelete={can("document.delete")}
        />
      );
    case "development":
      return <DevelopmentTab studentId={studentId} />;
    case "strengths_needs":
      return <StrengthsTab studentId={studentId} />;
    case "history":
      return <HistoryTab studentId={studentId} canAddMilestone={can("profile.add_quick_items")} />;
    default:
      return null;
  }
}
