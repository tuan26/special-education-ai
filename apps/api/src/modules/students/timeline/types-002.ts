import { registerTimelineEventType, type TimelineEventTypeDef } from "./registry.ts";

/**
 * Every 002 event category of FR-046, registered once here (T033) so each lane emits events from its own
 * service without touching another lane's folder (T048, T062, T076, T077, T096, T116, T139, T146, T147).
 * Sensitivity follows the object's section (data-model §2.9): consent events S1 (managers only, FR-046);
 * external assessment events S3M (summary without content); family-sensitive profile changes S2F.
 * Documents: one type per sensitivity group so the event is never more visible than the document's metadata
 * (S3 documents → S3M event; plan "Ghi chú triển khai").
 */
const t = (
  type: string,
  sensitivity: TimelineEventTypeDef["sensitivity"],
  allowedParams: string[] = [],
): TimelineEventTypeDef => ({
  type,
  ownerFeature: "002",
  sensitivity,
  summaryKey: `timeline.${type}`,
  allowedParams,
});

export const TIMELINE_TYPES_002: readonly TimelineEventTypeDef[] = [
  // Tạo hồ sơ; vòng đời theo học
  t("student.profile.created", "S0"),
  t("student.enrollment.started", "S0", ["status"]),
  t("student.enrollment.status_changed", "S0", ["fromStatus", "toStatus"]),
  // Gộp hồ sơ trùng (FR-006, D-35): sự kiện trên hồ sơ giữ lại; ref = hồ sơ bị gộp
  t("student.profile.merged", "S1"),
  // Chuyển chi nhánh
  t("student.branch.transferred", "S1", ["fromBranchId", "toBranchId"]),
  // Phân công
  t("student.assignment.started", "S0", ["careRole"]),
  t("student.assignment.ended", "S0", ["careRole"]),
  // Hồ sơ khám (thêm, xác minh, đính chính, thay thế) — tóm tắt không nội dung
  t("student.assessment.added", "S3M", ["recordType"]),
  t("student.assessment.verified", "S3M", ["recordType"]),
  t("student.assessment.corrected", "S3M", ["recordType"]),
  t("student.assessment.superseded", "S3M", ["recordType"]),
  // Cập nhật hồ sơ phát triển
  t("student.profile.updated", "S2", ["itemKind", "domainCode"]),
  t("student.profile.family_updated", "S2F", ["itemKind"]),
  // Thêm tài liệu (theo nhóm mức nhạy cảm của loại tài liệu)
  t("student.document.added", "S1", ["docType"]),
  t("student.work.added", "S2", ["docType"]),
  t("student.health_document.added", "S3M", ["docType"]),
  // Ghi nhận / rút đồng ý — chỉ quản lý thấy
  t("student.consent.recorded", "S1", ["purposeCode"]),
  t("student.consent.withdrawn", "S1", ["purposeCode"]),
  // Mốc phát triển thủ công (FR-047)
  t("student.milestone.recorded", "S2", ["domainCode"]),
  t("student.milestone.revised", "S2", ["domainCode"]),
];

for (const def of TIMELINE_TYPES_002) registerTimelineEventType(def);
