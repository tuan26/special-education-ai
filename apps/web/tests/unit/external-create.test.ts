import { CreateExternalAssessmentRequest } from "@sea/contracts";
import { describe, expect, it } from "vitest";
import {
  attachable,
  emptyExternalForm,
  externalRequest,
  validateExternalContent,
  validateExternalMeta,
  type ExternalForm,
} from "@/components/students/records/external-create";
import type { DocumentRow } from "@/components/students/records/api";

// Lane H (c): "Thêm hồ sơ khám" mirrors the API rules (FR-031, FR-032) and sends a request the contract accepts.
const now = new Date("2026-12-07T03:00:00Z");
const filled: ExternalForm = {
  ...emptyExternalForm(),
  recordType: "developmental_assessment",
  facilityName: "Bệnh viện Nhi (GIẢ LẬP)",
  facilityType: "hospital",
  examinedOn: "2026-11-20",
  providedBy: "guardian",
  verbatimResult: "Kết quả chép nguyên văn (GIẢ LẬP)",
};

describe("external assessment create form", () => {
  it("step 1 requires record type, facility, facility type, date and source", () => {
    expect(Object.keys(validateExternalMeta(emptyExternalForm(), now)).sort()).toEqual(
      ["examinedOn", "facilityName", "facilityType", "providedBy", "recordType"].sort(),
    );
    expect(validateExternalMeta(filled, now)).toEqual({});
  });
  it("mirrors the server type rules: diagnosis only from guardian, specialty needed, no future date", () => {
    expect(
      validateExternalMeta({ ...filled, recordType: "diagnosis", providedBy: "facility_direct" }, now),
    ).toHaveProperty("providedBy");
    expect(validateExternalMeta({ ...filled, recordType: "specialty_assessment" }, now)).toHaveProperty(
      "specialty",
    );
    expect(validateExternalMeta({ ...filled, examinedOn: "2026-12-08" }, now)).toHaveProperty("examinedOn");
  });
  it("step 2 requires the verbatim text", () => {
    expect(validateExternalContent({ ...filled, verbatimResult: "  " })).toHaveProperty("verbatimResult");
    expect(validateExternalContent(filled)).toEqual({});
  });
  it("builds a request accepted by the contract (specialty only for specialty assessments)", () => {
    const req = externalRequest({
      ...filled,
      specialty: "motor",
      documentIds: ["00000000-0000-4000-8000-000000000009"],
    });
    expect(req).not.toHaveProperty("specialty");
    expect(CreateExternalAssessmentRequest.safeParse(req).success).toBe(true);
    const sp = externalRequest({ ...filled, recordType: "specialty_assessment", specialty: "motor" });
    expect(sp.specialty).toBe("motor");
    expect(CreateExternalAssessmentRequest.safeParse(sp).success).toBe(true);
  });
  it("only external-assessment documents that are not infected are listed", () => {
    const doc = (
      id: string,
      docType: DocumentRow["docType"],
      scanStatus: DocumentRow["scanStatus"],
    ): DocumentRow => ({
      id,
      docType,
      scanStatus,
      displayName: id,
      uploadedByName: "x",
      uploadedAt: "2026-12-01T00:00:00Z",
    });
    expect(
      attachable([
        doc("a", "external_assessment", "clean"),
        doc("b", "external_assessment", "pending"),
        doc("c", "external_assessment", "infected"),
        doc("d", "consent_form", "clean"),
      ]).map((d) => d.id),
    ).toEqual(["a", "b"]);
  });
});
