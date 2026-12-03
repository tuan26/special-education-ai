import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { runFullScenario } from "../../support/scenario.ts";

// SC-005 / T113: every action family listed in FR-026 is written to the audit log by the real API.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let actions: Set<string>;

const FR026: Record<string, string[]> = {
  "đăng nhập thành công/thất bại": ["auth.login.succeeded", "auth.login.failed"],
  "khóa tài khoản / vượt giới hạn": ["auth.lockout"],
  "khôi phục C1/C2 (yêu cầu, xác minh, hoàn tất)": [
    "auth.password.reset_requested",
    "auth.password.reset_completed",
    "auth.recovery.account_code_used",
    "recovery.verified",
    "recovery.completed",
  ],
  "thay thế tài khoản": ["member.account_replaced"],
  "thêm/xóa thiết bị xác thực": ["auth.mfa.factor_added", "auth.mfa.factor_removed"],
  "token reuse": ["auth.token_reuse_detected"],
  "bật/tắt/đặt lại MFA": ["auth.mfa.enabled", "auth.mfa.disabled"],
  "tạo lại mã khôi phục": ["auth.mfa.recovery_regenerated", "auth.recovery.account_codes_regenerated"],
  "mời/kích hoạt/vô hiệu hóa": [
    "invitation.sent",
    "membership.activated",
    "membership.deactivated",
    "member.username_created",
  ],
  "gán/thu hồi vai trò": ["role.granted", "role.revoked"],
  "tổ chức và chi nhánh": [
    "org.created",
    "org.updated",
    "org.suspended",
    "org.reactivated",
    "branch.created",
    "branch.updated",
    "branch.deactivated",
  ],
  "truy cập bị từ chối": ["access.denied"],
  "ngữ cảnh tenant bị từ chối": ["tenant.context_rejected"],
  "xuất và tải dữ liệu": ["export.requested", "export.downloaded"],
  "bật/tắt module": ["module.enabled", "module.disabled"],
  "thao tác của QT SaaS / phiên": ["session.context_switched", "auth.logout", "auth.reauth"],
};

beforeAll(async () => {
  await runFullScenario(admin, appDb);
  actions = new Set(
    (await admin.selectFrom("audit_events").select("action").distinct().execute()).map((r) => r.action),
  );
}, 120_000);
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("FR-026 audit action catalog", () => {
  for (const [family, list] of Object.entries(FR026)) {
    it(`records: ${family}`, () => {
      for (const a of list) expect(actions, a).toContain(a);
    });
  }
});
