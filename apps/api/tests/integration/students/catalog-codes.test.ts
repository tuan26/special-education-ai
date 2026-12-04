import { DevelopmentDomainCode, PurposeCode, SourceCode } from "@sea/contracts";
import { afterAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";

// T036: the shared Zod enums are the same codes the migrations seed in the global catalog tables.
const admin = dbAs("admin");
afterAll(() => admin.destroy());

const codes = async (table: "development_domains" | "source_categories" | "consent_purposes") =>
  (await admin.selectFrom(table).select("code").execute()).map((r) => r.code).sort();

describe("catalog codes = @sea/contracts enums", () => {
  it("development_domains, source_categories, consent_purposes", async () => {
    expect(await codes("development_domains")).toEqual([...DevelopmentDomainCode.options].sort());
    expect(await codes("source_categories")).toEqual([...SourceCode.options].sort());
    expect(await codes("consent_purposes")).toEqual([...PurposeCode.options].sort());
  });
});
