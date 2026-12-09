"use client";

import { useMemo } from "react";
import { useCurrentSession } from "@/components/shell/session-gate";
import { STUDENT_DATA_KIND, type StudentDataSource } from "./data-source";
import { httpStudentData } from "./http-adapter";
import type { MockViewer } from "./mock-adapter";

export { STUDENT_DATA_KIND };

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
    listDrafts: call("listDrafts"),
    listTransfers: call("listTransfers"),
    requestTransfer: call("requestTransfer"),
    decideTransfer: call("decideTransfer"),
    importTemplateUrl: call("importTemplateUrl"),
    uploadImport: call("uploadImport"),
    getMappingSuggestion: call("getMappingSuggestion"),
    confirmMapping: call("confirmMapping"),
    mergePreview: call("mergePreview"),
    merge: call("merge"),
    addGuardian: call("addGuardian"),
    lookupGuardians: call("lookupGuardians"),
    relationshipHistory: call("relationshipHistory"),
    updateRelationship: call("updateRelationship"),
    restrictRelationship: call("restrictRelationship"),
    endRelationship: call("endRelationship"),
    verifyRelationship: call("verifyRelationship"),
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
