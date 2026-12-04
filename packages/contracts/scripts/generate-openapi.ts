/**
 * Generates packages/contracts/openapi.json from the Zod schemas (R-20).
 * Each feature registers its operations in `operations` below as routes are implemented.
 */
import { writeFileSync } from "node:fs";
import { z } from "zod";
import {
  consentComponents,
  ErrorCode,
  HealthResponse,
  importsComponents,
  ProblemDetail,
  studentsComponents,
} from "../src/index.ts";

const json = (schema: z.ZodType) => z.toJSONSchema(schema, { target: "openapi-3.0" });

/** Feature 002 schemas (students, consent, imports): common schemas from T036, the rest added per user story. */
const feature002 = Object.fromEntries(
  Object.entries({ ...studentsComponents, ...consentComponents, ...importsComponents }).map(
    ([name, schema]) => [name, json(schema)],
  ),
);

const doc = {
  openapi: "3.1.0",
  info: { title: "Special Education AI API", version: "1.0.0" },
  components: {
    schemas: {
      ProblemDetail: json(ProblemDetail),
      ErrorCode: json(ErrorCode),
      HealthResponse: json(HealthResponse),
      ...feature002,
    },
  },
  paths: {
    "/api/v1/health/live": {
      get: {
        responses: {
          "200": {
            description: "Liveness",
            content: { "application/json": { schema: { $ref: "#/components/schemas/HealthResponse" } } },
          },
        },
      },
    },
  },
};

writeFileSync(new URL("../openapi.json", import.meta.url), JSON.stringify(doc, null, 2) + "\n");
console.warn("openapi.json generated");
