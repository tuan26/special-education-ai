import { afterEach, describe, expect, it, vi as mock } from "vitest";
import { recordsApi } from "@/components/students/records/api";
import { httpStudentData } from "@/lib/students/http-adapter";

// Lane C web wiring (T097–T098, T111–T112, T141, T181): records clients speak the contracts (responses validated),
// uploads go as multipart, and the specialist overview is mapped to the screen model with METADATA only.
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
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

const SID = "0190aaaa-0000-7000-8000-000000000001";
const AID = "0190aaaa-0000-7000-8000-0000000000a1";
const now = "2026-12-01T00:00:00.000Z";

describe("records http clients (Lane C)", () => {
  it("timeline: filters in the query, response validated (milestone text kept)", async () => {
    const calls = stubFetch(() =>
      json(200, {
        items: [
          {
            id: AID,
            type: "student.milestone.recorded",
            ownerFeature: "002",
            occurredOn: "2026-11-20",
            recordedAt: now,
            source: "N3_TEACHER_OBSERVATION",
            summaryKey: "timeline.student.milestone.recorded",
            params: {},
            refType: "profile_item",
            refId: AID,
            domainCode: null,
            milestoneText: "Tự cầm thìa (GIẢ LẬP)",
          },
        ],
        nextCursor: null,
      }),
    );
    const page = await recordsApi.timeline(SID, { types: "student.milestone.recorded", from: "2026-11-01" });
    expect(page.items[0]!.milestoneText).toBe("Tự cầm thìa (GIẢ LẬP)");
    expect(calls[0]!.url).toContain(`/students/${SID}/timeline?`);
    expect(calls[0]!.url).toContain("from=2026-11-01");
  });

  it("invalid response is rejected (contract validation)", async () => {
    stubFetch(() => json(200, { items: [{ id: "x" }], nextCursor: null }));
    await expect(recordsApi.timeline(SID, {})).rejects.toBeTruthy();
  });

  it("document upload is multipart with the document type", async () => {
    const calls = stubFetch(() => json(201, { items: [{ id: AID, fileId: AID, scanStatus: "pending" }] }));
    await recordsApi.uploadDocuments(SID, "child_work", [
      new File(["x"], "tranh.png", { type: "image/png" }),
    ]);
    const body = calls[0]!.init.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect(body.get("docType")).toBe("child_work");
    expect(calls[0]!.init.method).toBe("POST");
  });

  it("specialist overview: contract → screen model, verified metadata only, prior assessor mapped", async () => {
    stubFetch(() =>
      json(200, {
        student: {
          id: SID,
          fullName: "Nguyễn Văn Giả (GIẢ LẬP)",
          birthMonth: "2020-05-01",
          status: "active",
          branchName: "CN1",
          isSynthetic: true,
        },
        safetyNotes: [],
        strengths: [],
        interests: [],
        motivators: [],
        supportNeeds: [],
        helpfulSupports: [],
        appliedApproaches: [],
        domains: [{ domainCode: "MOTOR", dataState: "no_data", version: 0 }],
        externalSummary: [
          {
            recordType: "developmental_assessment",
            assessmentId: AID,
            facilityName: "BV Mẫu",
            examinedOn: "2025-06-01",
          },
        ],
        sharedRecommendations: [],
        priorAssessments: [
          {
            id: AID,
            assessor: "Trường cũ (GIẢ LẬP)",
            assessedOn: "2025-01-01",
            summary: "Tóm tắt",
            isVerbatim: false,
            sourceCode: "N2_EDUCATIONAL_ASSESSMENT",
            createdAt: now,
          },
        ],
        completeness: { done: 2, total: 8, missing: [] },
        recentUpdates: [
          { id: AID, at: now, target: "development_domain", summary: "Cập nhật hồ sơ phát triển" },
        ],
      }),
    );
    const o = await httpStudentData.getSpecialistOverview(SID);
    expect(o.externalAssessments).toEqual([
      {
        id: AID,
        recordType: "developmental_assessment",
        facilityName: "BV Mẫu",
        examinedOn: "2025-06-01",
        verificationStatus: "verified",
      },
    ]);
    expect(o.priorAssessments[0]!.assessorName).toBe("Trường cũ (GIẢ LẬP)");
    expect(o.familyPriorities).toEqual([]);
    expect(o.recentUpdates[0]!.target).toBe("development_domain");
  });

  it("closing the reason window calls the contract route (DELETE /sensitive-access/current, not per child)", async () => {
    const calls = stubFetch(() => new Response(null, { status: 204 }));
    await recordsApi.closeAccess();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.init.method).toBe("DELETE");
    expect(new URL(calls[0]!.url, "http://x").pathname).toBe("/api/v1/sensitive-access/current");
  });
});
