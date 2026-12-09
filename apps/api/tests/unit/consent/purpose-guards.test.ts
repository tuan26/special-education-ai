import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PURPOSE_CODES, PURPOSE_GUARDS, purposesGuarding } from "../../../src/modules/consent/index.ts";

// T029 / R2-05: PURPOSE_GUARDS mirrors specs/002-student-profile/contracts/permissions.md §4 (purpose → blocked
// operations). Every purpose of the contract has guards; operation codes are stable identifiers used by services.
const md = readFileSync(
  new URL("../../../../../specs/002-student-profile/contracts/permissions.md", import.meta.url),
  "utf8",
);
const rows = md
  .split("## 4.")[1]!
  .split("\n")
  .filter((l) => /^\| M[1-5] \|/.test(l))
  .map((l) => l.split("|")[1]!.trim());

describe("PURPOSE_GUARDS (permissions.md §4)", () => {
  it("covers exactly the five purposes M1–M5 of the contract", () => {
    expect(rows).toEqual(["M1", "M2", "M3", "M4", "M5"]);
    expect(PURPOSE_CODES.map((p) => p.slice(0, 2))).toEqual(rows);
    for (const p of PURPOSE_CODES) expect(PURPOSE_GUARDS[p].length, p).toBeGreaterThan(0);
  });
  it("maps the operations listed in §4", () => {
    expect(PURPOSE_GUARDS.M1_EDUCATION_RECORD).toEqual(
      expect.arrayContaining([
        "profile.write_s2",
        "profile.write_s2f",
        "milestone.add",
        "prior_assessment.create",
        "assignment.specialist_start",
        "student.set_status_active",
        "import.apply_s2_fields",
      ]),
    );
    expect(PURPOSE_GUARDS.M2_HEALTH_RECORD).toEqual(
      expect.arrayContaining(["s3.create", "document.upload_s3", "profile.safety_note_health"]),
    );
    expect(PURPOSE_GUARDS.M3_CHILD_PHOTO).toEqual(
      expect.arrayContaining(["student.photo_set", "files.normalize_child_photo"]),
    );
    expect(PURPOSE_GUARDS.M5_AI_PROCESSING).toEqual(["ai.processing"]);
  });
  it("purposesGuarding() finds the purposes for an operation; unknown operations are guarded by nothing", () => {
    expect(purposesGuarding("s3.create")).toEqual(["M2_HEALTH_RECORD"]);
    expect(purposesGuarding("ai.processing")).toEqual(["M5_AI_PROCESSING"]);
    expect(purposesGuarding("nope")).toEqual([]);
  });
});
