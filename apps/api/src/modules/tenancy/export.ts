import { registerExporter } from "../platform/index.ts";

/** Administrative data of the organization (FR-039): organization, branches, staff, roles. No secrets. */
export function registerTenancyExporter() {
  registerExporter({
    key: "org_admin",
    action: "export.org_admin",
    async build(trx, ctx) {
      const org = await trx
        .selectFrom("organizations")
        .select([
          "display_name",
          "contact_email",
          "contact_phone",
          "address",
          "timezone",
          "status",
          "created_at",
        ])
        .where("id", "=", ctx.organizationId)
        .execute();
      const branches = await trx
        .selectFrom("branches")
        .select(["name", "address", "phone", "status", "created_at"])
        .orderBy("name")
        .execute();
      const members = await trx
        .selectFrom("memberships as m")
        .innerJoin("users as u", "u.id", "m.user_id")
        .select(["u.display_name", "u.email", "u.username", "m.status", "m.activated_at"])
        .orderBy("u.display_name")
        .execute();
      const roles = await trx
        .selectFrom("role_assignments as ra")
        .innerJoin("memberships as m", "m.id", "ra.membership_id")
        .innerJoin("users as u", "u.id", "m.user_id")
        .leftJoin("branches as b", "b.id", "ra.branch_id")
        .select(["u.display_name", "ra.role", "b.name as branch", "ra.granted_at", "ra.revoked_at"])
        .orderBy("u.display_name")
        .execute();
      return [
        {
          name: "To chuc",
          columns: [
            { key: "display_name", header: "Tên" },
            { key: "contact_email", header: "Email liên hệ" },
            { key: "contact_phone", header: "Điện thoại" },
            { key: "address", header: "Địa chỉ" },
            { key: "timezone", header: "Múi giờ" },
            { key: "status", header: "Trạng thái" },
            { key: "created_at", header: "Ngày tạo" },
          ],
          rows: org,
        },
        {
          name: "Chi nhanh",
          columns: [
            { key: "name", header: "Tên" },
            { key: "address", header: "Địa chỉ" },
            { key: "phone", header: "Điện thoại" },
            { key: "status", header: "Trạng thái" },
            { key: "created_at", header: "Ngày tạo" },
          ],
          rows: branches,
        },
        {
          name: "Nhan su",
          columns: [
            { key: "display_name", header: "Họ tên" },
            { key: "email", header: "Email" },
            { key: "username", header: "Tên đăng nhập" },
            { key: "status", header: "Trạng thái" },
            { key: "activated_at", header: "Ngày kích hoạt" },
          ],
          rows: members,
        },
        {
          name: "Vai tro",
          columns: [
            { key: "display_name", header: "Họ tên" },
            { key: "role", header: "Vai trò" },
            { key: "branch", header: "Chi nhánh" },
            { key: "granted_at", header: "Ngày cấp" },
            { key: "revoked_at", header: "Ngày thu hồi" },
          ],
          rows: roles,
        },
      ];
    },
  });
}
