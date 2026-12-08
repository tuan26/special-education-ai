import { beforeEach, describe, expect, it } from "vitest";
import { fieldLabel, fieldValue, mergeRequest } from "@/components/students/merge/merge-screen";
import { createMockStudentData, resetMockStore } from "@/lib/students/mock-adapter";
import { mockStudentId } from "@/lib/students/mock-fixtures";
import type { MergePreview } from "@/lib/students/types";
import { viMerge } from "@/messages/vi-merge";

// T196 (FR-006a): the merge screen sends a choice for every conflicting field, the unticked fills, and the preview
// token; labels and values are plain Vietnamese (no field codes, dates in dd/mm/yyyy). Synthetic data (GIẢ LẬP).
const preview: Pick<MergePreview, "fields" | "previewToken" | "kept"> = {
  kept: { id: "k", studentCode: "HS1", fullName: "A", branchName: "B", status: "active" },
  previewToken: "token-token-token-token",
  fields: [
    { field: "full_name", state: "conflict", keptValue: "Lý Tường Vi", mergedValue: "Ly Tuong Vi" },
    { field: "date_of_birth", state: "conflict", keptValue: "2020-10-10", mergedValue: "2020-10-01" },
    { field: "home_language", state: "fill", keptValue: null, mergedValue: "Tiếng Việt" },
    { field: "admin_note", state: "fill", keptValue: null, mergedValue: "Ghi chú" },
    { field: "group_label", state: "same", keptValue: "Lớp Mầm", mergedValue: "Lớp Mầm" },
  ],
};

describe("mergeRequest", () => {
  it("lists missing choices and never sends a merge without them", () => {
    const r = mergeRequest(preview, { full_name: "merged" }, new Set(), "duplicate_profile");
    expect(r.missing).toEqual(["date_of_birth"]);
  });
  it("carries choices, unticked fills, token and kept profile", () => {
    const r = mergeRequest(
      preview,
      { full_name: "kept", date_of_birth: "merged" },
      new Set(["admin_note"]),
      "duplicate_import",
    );
    expect(r.missing).toEqual([]);
    expect(r.body).toEqual({
      mergeIntoId: "k",
      reason: "duplicate_import",
      previewToken: "token-token-token-token",
      choices: { full_name: "kept", date_of_birth: "merged" },
      skipFill: ["admin_note"],
    });
  });
});

describe("labels", () => {
  it("shows fields and values in plain Vietnamese", () => {
    expect(fieldLabel("full_name")).toBe("Họ và tên");
    expect(fieldLabel("domain.COMMUNICATION")).toBe("Lĩnh vực phát triển: Giao tiếp và ngôn ngữ");
    expect(fieldValue("date_of_birth", "2020-10-01")).toBe("01/10/2020");
    expect(fieldValue("date_of_birth", "2020-10")).toBe("10/2020");
    expect(fieldValue("gender", "female")).toBe("Nữ");
    expect(fieldValue("home_language", null)).toBe(viMerge.empty);
    expect(fieldValue("domain.MOTOR", null, "conflict")).toBe(viMerge.hiddenValue);
  });
});

describe("synthetic adapter merge (T196 demo)", () => {
  beforeEach(() => resetMockStore());
  it("previews the duplicate pair, refuses a stale token, merges and marks the profile merged", async () => {
    const src = createMockStudentData({ role: "owner" });
    const dupe = mockStudentId(14);
    const kept = mockStudentId(12);
    const p = await src.mergePreview(dupe, kept);
    const state = Object.fromEntries(p.fields.map((f) => [f.field, f.state]));
    expect(state).toMatchObject({
      full_name: "conflict",
      date_of_birth: "conflict",
      home_language: "fill",
      admin_note: "conflict",
      preferred_name: "kept",
      group_label: "same",
    });
    expect(p.assignments.map((a) => a.outcome)).toEqual(["duplicate"]);
    await expect(
      src.merge(dupe, {
        mergeIntoId: kept,
        reason: "duplicate_import",
        previewToken: "x",
        choices: {},
        skipFill: [],
      }),
    ).rejects.toMatchObject({ code: "merge_preview_stale" });
    const res = await src.merge(dupe, {
      ...mergeRequest(
        p,
        { full_name: "kept", date_of_birth: "merged", admin_note: "kept" },
        new Set(),
        "duplicate_import",
      ).body,
    });
    expect(res.takenFromMerged?.sort()).toEqual(["date_of_birth", "home_language"]);
    const gone = await src.getStudent(dupe);
    expect(gone.status).toBe("merged");
    expect(gone.mergedIntoCode).toBe("HS00012");
    expect((await src.getStudent(kept)).dateOfBirth).toBe("2020-10-01");
  });
  it("teachers cannot preview a merge", async () => {
    const t = createMockStudentData({ role: "teacher" });
    await expect(t.mergePreview(mockStudentId(14), mockStudentId(12))).rejects.toMatchObject({ status: 404 });
  });
});
