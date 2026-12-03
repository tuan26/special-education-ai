import { sql } from "kysely";
import { z } from "zod";
import type { EmailSender } from "../email/email.ts";
import { registerJob } from "./jobs.ts";

/**
 * Hourly error alert (T108, FR-035, TC-25): e-mails the operator when the error count of the last hour exceeds the
 * threshold, or immediately when the audit chain is reported broken. Content is aggregate only (fingerprints and
 * counts), never tenant data.
 */
export const ERROR_ALERT_THRESHOLD = 20;

export function registerErrorAlertJob(deps: {
  email: EmailSender | null;
  to: string | null;
  now: () => Date;
}) {
  registerJob({
    name: "ops.error_alert",
    tenantScoped: false,
    systemActors: ["scheduler"],
    payload: z.object({}),
    async handler(ctx) {
      const since = new Date(deps.now().getTime() - 3600_000);
      const rows = (
        await sql<{ fingerprint: string; n: number }>`
        select fingerprint, count(*)::int as n from ops_error_events where occurred_at >= ${since} group by fingerprint order by n desc limit 10`.execute(
          ctx.trx,
        )
      ).rows;
      const total = rows.reduce((a, r) => a + r.n, 0);
      const chainBroken = rows.some((r) => r.fingerprint === "audit_chain_broken");
      if (total <= ERROR_ALERT_THRESHOLD && !chainBroken) return;
      if (!deps.email || !deps.to) throw new Error("alert recipient not configured");
      const lines = rows.map((r) => `- ${r.fingerprint}: ${r.n}`).join("\n");
      await deps.email.send({
        to: deps.to,
        subject: chainBroken
          ? "[Cảnh báo] Nhật ký kiểm toán có dấu hiệu bị sửa"
          : `[Cảnh báo] ${total} lỗi trong 1 giờ qua`,
        text: `Thống kê lỗi trong 1 giờ qua (không chứa dữ liệu người dùng):\n${lines}\n\nXem runbook infra/runbooks/incident.md.`,
      });
    },
  });
}
