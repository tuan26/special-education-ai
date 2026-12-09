import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AccessLogList, actionLabel, actorLabel } from "@/components/students/access-log";
import { allowedListKeys, studentExportLabel } from "@/components/students/export-dialog";
import { dialogCopy, linkActions, relationshipActions } from "@/components/students/guardians/links-section";
import { MyChildrenContent, consentBadgeStates } from "@/components/students/my-children";
import { viAccess } from "@/messages/vi-access";

// Lane E web (T119, T120, T145, T156): account-link actions, "Con của tôi", access history, export dialog copy.
const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const ALL = { create: true, decide: true, manage: true };
const NONE = { create: false, decide: false, manage: false };
const link = (status: "pending" | "verified" | "rejected" | "revoked") => ({
  id: "00000000-0000-4000-8000-000000000010",
  status,
  accountName: "Phụ huynh GIẢ LẬP",
});

describe("account links (T119)", () => {
  it("pending links can be verified or rejected, verified links revoked, closed links nothing", () => {
    expect(linkActions(link("pending"), ALL)).toEqual(["verify", "reject"]);
    expect(linkActions(link("verified"), ALL)).toEqual(["revoke"]);
    expect(linkActions(link("rejected"), ALL)).toEqual([]);
    expect(linkActions(link("revoked"), ALL)).toEqual([]);
    expect(linkActions(link("pending"), NONE)).toEqual([]);
  });

  it("relationship actions follow status and permission", () => {
    expect(relationshipActions({ status: "active" }, ALL)).toEqual(["link", "restrict", "end"]);
    expect(relationshipActions({ status: "restricted" }, ALL)).toEqual(["end"]);
    expect(relationshipActions({ status: "ended" }, ALL)).toEqual([]);
    expect(relationshipActions({ status: "active" }, { ...NONE, create: true })).toEqual(["link"]);
  });

  it("dialogs state the consequence: no self-verification, restrict revokes links, revoke cannot recall data", () => {
    const verify = dialogCopy(
      { kind: "verify", link: link("pending") },
      { verificationStatus: "unverified" },
    );
    expect(verify.description).toContain("không thể tự xác minh");
    expect(verify.description).toContain(viAccess.links.verifyRelationshipToo);
    expect(
      dialogCopy({ kind: "verify", link: link("pending") }, { verificationStatus: "verified" }).description,
    ).not.toContain(viAccess.links.verifyRelationshipToo);
    const restrict = dialogCopy({ kind: "restrict" }, { verificationStatus: "verified" });
    expect(restrict.description).toContain("không cung cấp thông tin về trẻ");
    expect(restrict.description).toContain("thu hồi");
    expect(
      dialogCopy({ kind: "revoke", link: link("verified") }, { verificationStatus: "verified" }).description,
    ).toContain("không thể thu hồi");
  });
});

describe("Con của tôi (T120)", () => {
  const child = {
    studentId: "00000000-0000-4000-8000-000000000020",
    displayName: "Bé An GIẢ LẬP",
    branchName: "Chi nhánh GIẢ LẬP 1",
    status: "active" as const,
    assignees: [{ displayName: "Cô Lan GIẢ LẬP", careRole: "lead_teacher" }],
    consentStates: { M1_EDUCATION_RECORD: "granted" as const },
    isSynthetic: true,
    level: "P0" as const,
  };

  it("shows P0 fields, the GIẢ LẬP label and consent states in words", () => {
    const t = text(renderToStaticMarkup(h(MyChildrenContent, { data: { items: [child], pendingLinks: 0 } })));
    expect(t).toContain("Bé An GIẢ LẬP");
    expect(t).toContain("Chi nhánh GIẢ LẬP 1");
    expect(t).toContain("Đang học");
    expect(t).toContain("Cô Lan GIẢ LẬP (Giáo viên phụ trách)");
    expect(t).toContain("Đã đồng ý");
    expect(t).toContain("GIẢ LẬP");
    expect(t).not.toContain(viAccess.myChildren.pending);
  });

  it("pending links show 'Đang chờ trung tâm xác minh' and no child data", () => {
    const t = text(renderToStaticMarkup(h(MyChildrenContent, { data: { items: [], pendingLinks: 2 } })));
    expect(t).toContain("Đang chờ trung tâm xác minh");
    expect(t).toContain("2 liên kết");
    expect(t).toContain(viAccess.myChildren.empty);
  });

  it("missing consent purposes read as 'none'", () => {
    const s = consentBadgeStates({ M2_HEALTH_RECORD: "refused" });
    expect(s.M2_HEALTH_RECORD.state).toBe("refused");
    expect(s.M1_EDUCATION_RECORD.state).toBe("none");
    expect(Object.keys(s)).toHaveLength(5);
  });
});

describe("Lịch sử truy cập (T145)", () => {
  it("renders actor, action, outcome, branch and reason code only", () => {
    const t = text(
      renderToStaticMarkup(
        h(AccessLogList, {
          items: [
            {
              id: "00000000-0000-4000-8000-000000000030",
              occurredAt: "2026-12-01T03:00:00.000Z",
              actorName: "Quản lý GIẢ LẬP",
              actorType: "user",
              action: "student.document.downloaded",
              outcome: "success",
              branchName: "Chi nhánh GIẢ LẬP 1",
            },
            {
              id: "00000000-0000-4000-8000-000000000031",
              occurredAt: "2026-12-01T04:00:00.000Z",
              actorName: null,
              actorType: "system",
              action: "export.requested",
              outcome: "denied",
              reason: "students.list",
              branchName: null,
            },
          ],
        }),
      ),
    );
    expect(t).toContain("Tải tệp");
    expect(t).toContain("Quản lý GIẢ LẬP");
    expect(t).toContain("Chi nhánh lúc đó: Chi nhánh GIẢ LẬP 1");
    expect(t).toContain("Hệ thống");
    expect(t).toContain("Bị từ chối");
    expect(t).toContain("Lý do: students.list");
  });

  it("labels fall back to the code, never hide an event", () => {
    expect(actionLabel("student.unknown_action")).toBe("student.unknown_action");
    expect(actorLabel({ actorType: "user", actorName: null })).toBe(viAccess.accessLog.unknownActor);
    expect(text(renderToStaticMarkup(h(AccessLogList, { items: [] })))).toContain(viAccess.accessLog.empty);
  });
});

describe("export dialog (T156)", () => {
  it("offers only the keys the session may request", () => {
    expect(allowedListKeys(["export.students_list"])).not.toContain("students.pseudonymized");
    expect(allowedListKeys(["export.students_list"])).toHaveLength(6);
    expect(allowedListKeys(["export.students_pseudonymized"])).toEqual(["students.pseudonymized"]);
    expect(allowedListKeys([])).toEqual([]);
  });

  it("names 002 exports in the shared export list", () => {
    expect(studentExportLabel("students.full_bundle")).toBe(viAccess.exports.full);
    expect(studentExportLabel("students.consents")).toBe("Trạng thái đồng ý");
    expect(studentExportLabel("x.y")).toBe("x.y");
  });

  it("copy never claims downloaded or sent data can be recalled", () => {
    const all = JSON.stringify(viAccess);
    expect(viAccess.exports.noRecall).toContain("không thể thu hồi");
    expect(viAccess.exports.pseudonymizedNote).toContain("vẫn là dữ liệu cá nhân");
    expect(all).not.toMatch(/(?<!không )thể thu hồi (dữ liệu|tệp) đã/i);
    expect(viAccess.exports.body).toContain("24 giờ");
  });
});
