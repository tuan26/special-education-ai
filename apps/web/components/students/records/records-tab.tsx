"use client";

import type { StudentTab } from "@/lib/students/types";
import { AccessLogSection } from "../access-log";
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
      return (
        <div className="flex flex-col gap-6">
          <HistoryTab studentId={studentId} canAddMilestone={can("profile.add_quick_items")} />
          {/* Lane E (T145): access history for owner / branch manager. */}
          {can("access_log.read") ? <AccessLogSection studentId={studentId} /> : null}
        </div>
      );
    default:
      return null;
  }
}
