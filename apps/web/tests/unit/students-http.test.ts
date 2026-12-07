import { ErrorCode } from "@sea/contracts";
import { afterEach, describe, expect, it, vi as mock } from "vitest";
import { messageForCode } from "@/lib/api/errors";
import { draftPayload, httpStudentData } from "@/lib/students/http-adapter";
import { vi } from "@/messages/vi";

// T053–T055 wiring: the real HTTP adapter speaks the US1 contract (packages/contracts) and the UI has a Vietnamese
// message for every API error code, including the 002 codes consent_required / real_data_locked / file_not_ready.
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": status >= 400 ? "application/problem+json" : "application/json" },
  });

type Call = { url: string; init: RequestInit };
function stubFetch(handler: (url: string, init: RequestInit) => Response): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = mock.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return handler(call.url, call.init);
  }) as typeof fetch;
  return calls;
}
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const ID = "0190aaaa-0000-7000-8000-000000000001";
const BRANCH = "0190aaaa-0000-7000-8000-0000000000b1";
const item = {
  id: ID,
  studentCode: "HS00001",
  fullName: "Nguyễn Văn Giả (GIẢ LẬP)",
  birthMonth: "2020-05-01",
  branchId: BRANCH,
  branchName: "CN1 (GIẢ LẬP)",
  status: "intake",
  isSynthetic: true,
  assignees: [],
  completeness: { done: 1, total: 8 },
  flags: ["no_assignee"],
};
const detail = {
  ...item,
  dateOfBirth: "2020-05-17",
  dobPrecision: "day",
  startsOn: "2026-12-01",
  tabs: ["overview", "guardians", "history", "documents"],
  completeness: { done: 1, total: 8, missing: [{ group: "consent_m1", actionHint: "x" }] },
  warnings: [],
  version: 1,
};

describe("http student adapter (US1)", () => {
  it("search posts the filters in the body (names never in the URL) and validates the list", async () => {
    const calls = stubFetch(() => json(200, { items: [item], nextCursor: null }));
    const r = await httpStudentData.search({ q: "Nguyễn", flags: ["no_assignee"] });
    expect(r.items[0]!.studentCode).toBe("HS00001");
    expect(calls[0]!.url).toBe("/api/v1/students/search");
    expect(calls[0]!.init.method).toBe("POST");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ q: "Nguyễn", flags: ["no_assignee"] });
  });

  it("a response that breaks the contract is rejected (invalid_response)", async () => {
    stubFetch(() => json(200, { items: [{ id: "not-a-uuid" }], nextCursor: null }));
    await expect(httpStudentData.search({})).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("getStudent validates the detail", async () => {
    stubFetch(() => json(200, detail));
    const d = await httpStudentData.getStudent(ID);
    expect(d.tabs).toContain("guardians");
    expect(d.completeness.missing[0]!.group).toBe("consent_m1");
  });

  it("createStudent: 201 → created; 409 possible_duplicate → candidates (out of scope: no id)", async () => {
    stubFetch(() => json(201, detail));
    expect(
      await httpStudentData.createStudent({
        fullName: "A",
        dateOfBirth: "2020-05-17",
        dobPrecision: "day",
        branchId: BRANCH,
        startsOn: "2026-12-01",
      }),
    ).toEqual({ kind: "created", student: { id: ID, studentCode: "HS00001", fullName: item.fullName } });
    stubFetch(() =>
      json(409, {
        type: "https://errors.sea.invalid/possible_duplicate",
        title: "x",
        status: 409,
        code: "possible_duplicate",
        candidates: [{ studentCode: "HS00007", branchName: "CN2", inScope: false }],
      }),
    );
    expect(
      await httpStudentData.createStudent({
        fullName: "A",
        dateOfBirth: "2020-05-17",
        dobPrecision: "day",
        branchId: BRANCH,
        startsOn: "2026-12-01",
      }),
    ).toEqual({
      kind: "possible_duplicate",
      candidates: [{ studentCode: "HS00007", branchName: "CN2", inScope: false }],
    });
  });

  it("saveDraft sends { payload } without empty values or submit-only keys; PUT when the draft exists", async () => {
    const draft = {
      id: ID,
      payload: { fullName: "A" },
      updatedAt: "2026-12-05T01:00:00.000Z",
      expiresAt: "2026-12-12T01:00:00.000Z",
    };
    const calls = stubFetch(() => json(200, draft));
    await httpStudentData.saveDraft({
      payload: {
        fullName: "A",
        branchId: "",
        draftId: ID,
        guardian: { fullName: "B", phone: "", relationType: "mother" },
      },
    });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      payload: { fullName: "A", guardian: { fullName: "B", relationType: "mother" } },
    });
    await httpStudentData.saveDraft({ id: ID, payload: { fullName: "A" } });
    expect(calls[1]!.init.method).toBe("PUT");
    expect(calls[1]!.url).toBe(`/api/v1/student-drafts/${ID}`);
    expect(draftPayload({ duplicateAcknowledged: true, fullName: "" })).toEqual({});
  });

  it("listBranches maps the 001 `{ items }` response", async () => {
    stubFetch(() =>
      json(200, { items: [{ id: BRANCH, name: "CN1", status: "active", address: null, managers: [] }] }),
    );
    expect(await httpStudentData.listBranches()).toEqual([{ id: BRANCH, name: "CN1", status: "active" }]);
  });

  it("listGuardians validates the S1 relationship list", async () => {
    stubFetch(() =>
      json(200, [
        {
          id: ID,
          guardian: { id: BRANCH, fullName: "Mẹ (GIẢ LẬP)", phone: "+84912000111" },
          relationType: "mother",
          hasConsentAuthority: false,
          mayBeContacted: true,
          isPrimaryContact: true,
          status: "active",
          verificationStatus: "unverified",
          version: 2,
          accountLinks: [],
        },
      ]),
    );
    const r = await httpStudentData.listGuardians(ID);
    expect(r[0]!.verificationStatus).toBe("unverified");
    expect(r[0]!.version).toBe(2);
  });
});

describe("Vietnamese error messages", () => {
  it("every API error code has its own message (no fallback to the generic one)", () => {
    const messages = vi.apiErrors as Record<string, string>;
    for (const code of ErrorCode.options) {
      expect(messages[code], code).toBeTruthy();
      expect(messageForCode(code)).not.toBe(vi.apiErrors.unknown);
    }
  });

  it("002 codes: consent required, real-data lock, file not ready", () => {
    expect(messageForCode("consent_required")).toMatch(/đồng ý/);
    expect(messageForCode("real_data_locked")).toMatch(/giả lập/);
    expect(messageForCode("file_not_ready")).toMatch(/kiểm tra an toàn/);
  });
});

describe("http student adapter (US10 transfers, T149)", () => {
  const transfer = {
    id: "0190aaaa-0000-7000-8000-0000000000a1",
    studentId: ID,
    fromBranchId: BRANCH,
    fromBranchName: "CN1 (GIẢ LẬP)",
    toBranchId: "0190aaaa-0000-7000-8000-0000000000b2",
    toBranchName: "CN2 (GIẢ LẬP)",
    effectiveOn: "2026-12-10",
    reasonCode: "family_moved",
    status: "pending",
    requestedByName: "Quản lý (GIẢ LẬP)",
    expiresAt: "2026-12-16T00:00:00.000Z",
    createdAt: "2026-12-02T00:00:00.000Z",
    keptAssignmentIds: [],
    canDecide: true,
    canCancel: false,
  };

  it("transfer targets (D-36) come as id + name; pending list hides the child when not visible", async () => {
    const calls = stubFetch((url) =>
      url.includes("/branches")
        ? json(200, [{ id: BRANCH, name: "CN1 (GIẢ LẬP)" }])
        : json(200, {
            items: [transfer, { ...transfer, studentName: "Bé A (GIẢ LẬP)", studentIsSynthetic: true }],
          }),
    );
    const branches = await httpStudentData.listBranches("transfer_target");
    expect(calls[0]!.url).toContain("purpose=transfer_target");
    expect(branches).toEqual([{ id: BRANCH, name: "CN1 (GIẢ LẬP)", status: "active" }]);
    const list = await httpStudentData.listTransfers();
    expect(calls[1]!.url).toContain("/branch-transfers?status=pending");
    expect(list[0]!.student).toBeUndefined();
    expect(list[0]!.canDecide).toBe(true);
    expect(list[1]!.student).toMatchObject({ id: ID, fullName: "Bé A (GIẢ LẬP)", isSynthetic: true });
  });

  it("request posts the contract body and returns the reminder count", async () => {
    const calls = stubFetch(() => json(201, { ...transfer, status: "applied", parentRoleReminder: 1 }));
    const r = await httpStudentData.requestTransfer(ID, {
      toBranchId: transfer.toBranchId,
      effectiveOn: "2026-12-10",
      reasonCode: "family_moved",
    });
    expect(calls[0]!.url).toContain(`/students/${ID}/transfers`);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      toBranchId: transfer.toBranchId,
      effectiveOn: "2026-12-10",
      reasonCode: "family_moved",
    });
    expect(r.status).toBe("applied");
    expect(r.parentRoleReminder).toBe(1);
  });
});
