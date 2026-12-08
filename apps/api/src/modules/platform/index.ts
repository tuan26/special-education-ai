export {
  enqueuePlatformJob,
  enqueueSystemTenantJob,
  memoryJobQueue,
  enqueueTenantJob,
  registerJob,
  registeredJobNames,
  resetJobRegistry,
  runJob,
  Envelope,
  type JobDefinition,
  type JobOutcome,
  type JobQueue,
  type JobRunContext,
} from "./jobs/jobs.ts";
export { signEnvelope, verifyEnvelope, type JobKeyRing } from "./jobs/signing.ts";
export { createPgBoss, ensureQueue, pgBossQueue } from "./jobs/pg-boss-queue.ts";
export { createDbErrorReporter, redactMessage, type ErrorReporter } from "./errors/error-reporter.ts";
export {
  memoryEmailSender,
  smtpEmailSender,
  templates,
  type EmailMessage,
  type EmailSender,
} from "./email/index.ts";
export { registerAuditJobs } from "./jobs/audit-verify.ts";
export {
  localFileStorage,
  memoryFileStorage,
  signDownload,
  verifyDownload,
  DOWNLOAD_LINK_TTL_MS,
  type FileStorage,
} from "./files/storage.ts";
export {
  registerExporter,
  registerExportJobs,
  requestExport,
  getExport,
  listOwnExports,
  exportDownloadLink,
  EXPORT_TTL_MS,
  type Exporter,
  type ExportOptions,
} from "./export/export.ts";
export { registerAuditExporter } from "./export/audit-exporter.ts";
// 002 T193 (FR-065a): export scope stamp + the shared 4-stage check.
export {
  assertExportStillAllowed,
  buildScopeStamp,
  ExportScopeChangedError,
  SCOPE_CHANGED_TITLE,
  type ExportStage,
  type ExportSubject,
  type ScopeStamp,
  type SubjectsCheck,
} from "./export/scope.ts";
export { EXPORT_CLEANUP_JOB } from "./export/cleanup.ts";
export { neutralize, toCsv, toXlsx, type Sheet } from "./export/format.ts";
export { sanitizeImage, type UploadPurpose } from "./files/upload.ts";
export { registerErrorAlertJob, ERROR_ALERT_THRESHOLD } from "./jobs/error-alert.ts";
export { checkFileAccess, fileDownloadLink, readSignedFile } from "./files/download.ts";
// 002 (T030): file purpose registry, generic upload, malware scanning, central read gate.
export {
  registerFilePurpose,
  getFilePurpose,
  isReadable,
  type ConsentCheckpoint,
  type FilePurpose,
  type FilePurposeRule,
  type FileRow,
} from "./files/purposes.ts";
export {
  storeUpload,
  storeUploads,
  inspectUpload,
  readFileContent,
  readFileContentTx,
  FileNotReadyError,
  MAX_FILES_PER_UPLOAD,
  SCAN_JOB,
  NORMALIZE_JOB,
  type FileRef,
} from "./files/store.ts";
export {
  ClamdScanner,
  fakeScanner,
  limitScanner,
  type MalwareScanner,
  type ScanVerdict,
} from "./files/scanner.ts";
export { registerFileJobs, type FileJobDeps } from "./files/file-jobs.ts";
// 002 (T031): in-app notifications.
export {
  NOTIFICATION_TEMPLATES,
  notifyUser,
  listMyNotifications,
  markNotificationRead,
  type NotificationKind,
} from "./notifications/index.ts";
// 002 (T032): ZIP bundle exports.
export {
  registerBundleExporter,
  TEST_ONLY_resetBundleExporters,
  type BundleEntry,
  type BundleExporter,
  type BundleSubject,
} from "./export/bundle-registry.ts";
export { requestBundleExport, registerBundleJobs, BUNDLE_JOB, MAX_BUNDLE_BYTES } from "./export/bundle.ts";
