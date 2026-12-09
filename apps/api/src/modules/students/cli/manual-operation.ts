/**
 * Runbooks R3.4 / R6.4 (T198, FR-074): run a reviewed SQL script with the audit event `ops.manual_erasure` or
 * `ops.manual_split` in one transaction. Founder approval in writing is required BEFORE running (ticket id in
 * --approval). Always run with --dry-run first (everything is rolled back, nothing is audited).
 *   pnpm --filter @sea/api ops:manual-erasure -- --org <uuid> --student <uuid> --scope scope.json \
 *     --script reviewed.sql --reason guardian_request --approval PHIEU-2027-001 --approver <uuid> [--dry-run]
 *   pnpm --filter @sea/api ops:manual-split -- --org <uuid> --student <merged uuid> --kept <kept uuid> \
 *     --scope scope.json --script reviewed.sql --reason mistaken_merge --approval PHIEU-2027-002 --approver <uuid>
 * scope.json: { "<table>": ["<id>", …] } — identifiers only (allow-listed tables, checked in the database).
 */
import { readFileSync } from "node:fs";
import { userInfo } from "node:os";
import { parseArgs } from "node:util";
import type { Kysely } from "kysely";
import { createMigratorDb } from "../../../db/migrator.ts";
import type { DB } from "../../../db/types.ts";
import {
  MANUAL_OPERATION_REASONS,
  type ManualOperationKind,
  runManualOperation,
} from "../ops/manual-operation.ts";

const args = process.argv.slice(2).filter((a) => a !== "--");
const kind = args.shift() as ManualOperationKind;
const { values } = parseArgs({
  args,
  options: {
    org: { type: "string" },
    student: { type: "string" },
    kept: { type: "string" },
    scope: { type: "string" },
    script: { type: "string" },
    reason: { type: "string" },
    approval: { type: "string" },
    approver: { type: "string" },
    "dry-run": { type: "boolean", default: false },
  },
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const usage = () => {
  console.error(
    "Usage: <erasure|split> --org <uuid> --student <uuid> [--kept <uuid>] --scope <file.json> --script <file.sql> " +
      `--reason <${Object.values(MANUAL_OPERATION_REASONS).flat().join("|")}> --approval <ticket> --approver <uuid> [--dry-run]`,
  );
  process.exit(2);
};
if (
  (kind !== "erasure" && kind !== "split") ||
  ![values.org, values.student, values.approver].every((v) => v && UUID.test(v)) ||
  (kind === "split" && !(values.kept && UUID.test(values.kept))) ||
  !values.scope ||
  !values.script ||
  !values.reason ||
  !values.approval
)
  usage();

let scope: Record<string, string[]>;
let script: string;
try {
  scope = JSON.parse(readFileSync(values.scope!, "utf8")) as Record<string, string[]>;
  script = readFileSync(values.script!, "utf8");
} catch {
  console.error("Không đọc được tệp phạm vi (JSON) hoặc script.");
  process.exit(2);
}

const env = process.env;
const owner = createMigratorDb({
  host: env.DATABASE_HOST ?? "127.0.0.1",
  port: Number(env.DATABASE_PORT ?? 5432),
  database: env.DATABASE_NAME ?? "sea",
  user: "app_migrator",
  password: env.DB_MIGRATOR_PASSWORD,
}) as unknown as Kysely<DB>;
try {
  const out = await runManualOperation(owner, {
    kind,
    organizationId: values.org!,
    studentId: values.student!,
    keptStudentId: values.kept ?? null,
    scope: scope!,
    reason: values.reason!,
    approvalRef: values.approval!,
    approverUserId: values.approver!,
    operator: operatorName(),
    script: script!,
    dryRun: values["dry-run"],
  });
  console.log(
    out.dryRun
      ? `Chạy thử xong (đã hoàn tác, không ghi audit). SHA-256 script: ${out.scriptSha256}`
      : `Đã thực hiện và ghi audit ops.manual_${kind} (id ${out.auditId}). SHA-256 script: ${out.scriptSha256}`,
  );
} catch (e) {
  console.error(`Không thực hiện (đã hoàn tác toàn bộ): ${(e as Error).message}`);
  process.exitCode = 1;
} finally {
  await owner.destroy();
}

/** Who ran the command (same rule as the identity CLIs): SEA_OPERATOR, else the OS account. Never a secret. */
function operatorName(): string {
  const fromEnv = process.env.SEA_OPERATOR?.trim();
  if (fromEnv) return fromEnv.slice(0, 120);
  try {
    return process.env.SUDO_USER || userInfo().username;
  } catch {
    return "unknown";
  }
}
