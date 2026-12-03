import { sql } from "kysely";
import { branchFilter } from "../../authz/index.ts";
import { registerExporter } from "./export.ts";

/** Audit log export (FR-028): owner → whole organization; branch manager → events of their branches. */
export function registerAuditExporter() {
  registerExporter({
    key: "audit_events",
    action: "export.audit_events",
    async build(trx, ctx) {
      const only = branchFilter(ctx, "export.audit_events");
      let q = trx
        .selectFrom("audit_events as e")
        .leftJoin("users as u", "u.id", "e.actor_user_id")
        .leftJoin("branches as b", "b.id", "e.branch_id")
        .select([
          "e.seq",
          "e.created_at",
          "u.display_name as actor",
          "e.action",
          "e.outcome",
          "e.target_type",
          "e.target_id",
          "b.name as branch",
          "e.reason",
        ])
        .orderBy("e.seq")
        .limit(100_000);
      if (only) q = only.length ? q.where("e.branch_id", "in", only) : q.where(sql<boolean>`false`);
      const rows = await q.execute();
      return [
        {
          name: "Nhat ky kiem toan",
          columns: [
            { key: "seq", header: "STT" },
            { key: "created_at", header: "Thời điểm (UTC)" },
            { key: "actor", header: "Người thực hiện" },
            { key: "action", header: "Hành động" },
            { key: "outcome", header: "Kết quả" },
            { key: "target_type", header: "Loại đối tượng" },
            { key: "target_id", header: "Mã đối tượng" },
            { key: "branch", header: "Chi nhánh" },
            { key: "reason", header: "Lý do" },
          ],
          rows,
        },
      ];
    },
  });
}
