"use client";

import { useMemo } from "react";
import { useCurrentSession } from "@/components/shell/session-gate";
import { chooseDataSourceKind, type StudentDataSource } from "./data-source";
import { httpStudentData } from "./http-adapter";
import type { MockViewer } from "./mock-adapter";

/**
 * Inlined at build time by Next (NEXT_PUBLIC_*). In a production build the condition is a constant "http", so the
 * synthetic adapter chunk is never requested.
 */
export const STUDENT_DATA_KIND = chooseDataSourceKind({
  NEXT_PUBLIC_STUDENT_DATA_SOURCE: process.env.NEXT_PUBLIC_STUDENT_DATA_SOURCE,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
});

/** Wraps the synthetic adapter so its module (and fixtures) load only on first use, never in production. */
function lazyMock(viewer: MockViewer): StudentDataSource {
  let loaded: Promise<StudentDataSource> | null = null;
  const get = () => (loaded ??= import("./mock-adapter").then((m) => m.createMockStudentData(viewer)));
  const call =
    (key: Exclude<keyof StudentDataSource, "kind">) =>
    (...args: unknown[]) =>
      get().then((src) => (src[key] as (...a: unknown[]) => Promise<unknown>)(...args));
  return {
    kind: "mock",
    search: call("search"),
    getStudent: call("getStudent"),
    getTeacherCard: call("getTeacherCard"),
    getSpecialistOverview: call("getSpecialistOverview"),
    listGuardians: call("listGuardians"),
    listAssignments: call("listAssignments"),
    listAssignable: call("listAssignable"),
    addAssignment: call("addAssignment"),
    endAssignment: call("endAssignment"),
    listBranches: call("listBranches"),
    createStudent: call("createStudent"),
    saveDraft: call("saveDraft"),
    listTransfers: call("listTransfers"),
    requestTransfer: call("requestTransfer"),
    decideTransfer: call("decideTransfer"),
    importTemplateUrl: call("importTemplateUrl"),
    uploadImport: call("uploadImport"),
    getMappingSuggestion: call("getMappingSuggestion"),
    confirmMapping: call("confirmMapping"),
  } as unknown as StudentDataSource;
}

/** The data source for the signed-in viewer. Components use only this hook, never an adapter directly. */
export function useStudentData(): StudentDataSource {
  const { session } = useCurrentSession();
  const role = session.activeRole;
  const branch = session.scopes.find((s) => s.kind === "branch");
  const branchId = branch && branch.kind === "branch" ? branch.branchId : null;
  return useMemo(
    () => (STUDENT_DATA_KIND === "mock" ? lazyMock({ role, branchId }) : httpStudentData),
    [role, branchId],
  );
}
