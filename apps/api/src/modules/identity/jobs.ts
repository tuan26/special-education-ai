import { z } from "zod";
import { setUserContext } from "../../db/context.ts";
import { newId } from "../../shared/ids.ts";
import { registerJob, templates, type EmailSender } from "../platform/index.ts";
import { hashToken, newToken } from "./domain/tokens.ts";

/**
 * Identity background jobs. One-time links are generated INSIDE the job, so the raw token never sits in the
 * queue tables; only its hash is stored (R-05).
 */
const LINK_TTL_MS = 30 * 60 * 1000;

const NOTICE_TEXT: Record<string, { title: string; body: string }> = {
  password_changed: {
    title: "Mật khẩu đã được đổi",
    body: "Mật khẩu tài khoản của bạn vừa được đổi. Các phiên đăng nhập khác đã được đăng xuất.",
  },
  password_reset: {
    title: "Mật khẩu đã được đặt lại",
    body: "Mật khẩu tài khoản của bạn vừa được đặt lại. Mọi phiên đăng nhập đã được đăng xuất.",
  },
  mfa_enabled: {
    title: "Đã bật xác thực hai lớp",
    body: "Xác thực hai lớp vừa được bật cho tài khoản của bạn.",
  },
  mfa_disabled: {
    title: "Đã tắt xác thực hai lớp",
    body: "Xác thực hai lớp vừa bị tắt trên tài khoản của bạn.",
  },
  mfa_reset: {
    title: "Xác thực hai lớp đã được đặt lại",
    body: "Thiết bị xác thực của tài khoản vừa được đặt lại.",
  },
  mfa_factor_added: {
    title: "Thêm thiết bị xác thực",
    body: "Một thiết bị xác thực mới vừa được thêm vào tài khoản của bạn.",
  },
  mfa_factor_removed: {
    title: "Xóa thiết bị xác thực",
    body: "Một thiết bị xác thực vừa bị xóa khỏi tài khoản của bạn.",
  },
  mfa_recovery_regenerated: {
    title: "Tạo lại mã khôi phục",
    body: "Bộ mã khôi phục xác thực hai lớp vừa được tạo lại; bộ cũ không còn dùng được.",
  },
  mfa_recovery_code_used: {
    title: "Đã dùng mã khôi phục",
    body: "Một mã khôi phục xác thực hai lớp vừa được dùng để đăng nhập.",
  },
  account_recovery_regenerated: {
    title: "Tạo lại mã khôi phục tài khoản",
    body: "Bộ mã khôi phục tài khoản vừa được tạo lại.",
  },
  account_recovery_code_used: {
    title: "Đã dùng mã khôi phục tài khoản",
    body: "Một mã khôi phục tài khoản vừa được dùng để đặt lại mật khẩu.",
  },
  email_added: { title: "Đã thêm email", body: "Một địa chỉ email vừa được thêm vào tài khoản của bạn." },
  email_changed: { title: "Email đã thay đổi", body: "Địa chỉ email của tài khoản vừa được thay đổi." },
  new_device_login: {
    title: "Đăng nhập từ thiết bị mới",
    body: "Tài khoản của bạn vừa được đăng nhập từ một thiết bị hoặc trình duyệt chưa từng dùng.",
  },
  account_locked: {
    title: "Tài khoản tạm bị khóa đăng nhập",
    body: "Có nhiều lần nhập sai mật khẩu từ nhiều nơi nên tài khoản tạm bị khóa đăng nhập.",
  },
  recovery_requested: {
    title: "Có yêu cầu khôi phục tài khoản",
    body: "Trung tâm vừa xác minh trực tiếp và cấp mã đặt lại cho tài khoản của bạn.",
  },
  session_revoked_by_other: {
    title: "Phiên đăng nhập bị thu hồi",
    body: "Một phiên đăng nhập của bạn vừa bị thu hồi.",
  },
  token_reuse: {
    title: "Phát hiện dùng lại phiên đăng nhập",
    body: "Hệ thống phát hiện dấu hiệu phiên đăng nhập bị sao chép nên đã đăng xuất phiên đó.",
  },
  role_changed: { title: "Vai trò thay đổi", body: "Vai trò của bạn tại trung tâm vừa được thay đổi." },
};

export function registerIdentityJobs(deps: {
  email: EmailSender | null;
  appOrigin: string;
  now: () => Date;
}) {
  registerJob({
    name: "credential_link.deliver",
    tenantScoped: false,
    systemActors: ["identity"],
    payload: z.object({ userId: z.uuid(), kind: z.enum(["email_reset", "email_unlock"]) }),
    async handler(ctx, p) {
      if (!deps.email) throw new Error("email sender not configured");
      await setUserContext(ctx.trx, p.userId);
      const u = await ctx.trx
        .selectFrom("users")
        .select(["email", "status"])
        .where("id", "=", p.userId)
        .executeTakeFirst();
      if (!u?.email || u.status !== "active") return;
      const now = deps.now();
      const token = newToken();
      await ctx.trx
        .updateTable("credential_tokens")
        .set({ used_at: now })
        .where("user_id", "=", p.userId)
        .where("kind", "=", p.kind)
        .where("used_at", "is", null)
        .execute();
      await ctx.trx
        .insertInto("credential_tokens")
        .values({
          id: newId(),
          user_id: p.userId,
          kind: p.kind,
          token_hash: hashToken(token),
          issued_in_organization_id: null,
          created_by: null,
          expires_at: new Date(now.getTime() + LINK_TTL_MS),
          used_at: null,
          created_at: now,
        })
        .execute();
      const path = p.kind === "email_reset" ? "dat-lai-mat-khau" : "mo-khoa";
      const link = `${deps.appOrigin}/${path}?token=${token}`;
      await deps.email.send({
        to: u.email,
        ...(p.kind === "email_reset" ? templates.passwordReset({ link }) : templates.unlock({ link })),
      });
    },
  });

  registerJob({
    name: "email_verify.deliver",
    tenantScoped: false,
    systemActors: ["identity"],
    payload: z.object({ userId: z.uuid(), email: z.email() }),
    async handler(ctx, p) {
      if (!deps.email) throw new Error("email sender not configured");
      await setUserContext(ctx.trx, p.userId);
      const u = await ctx.trx
        .selectFrom("users")
        .select(["email", "status"])
        .where("id", "=", p.userId)
        .executeTakeFirst();
      if (!u || u.status !== "active") return;
      const now = deps.now();
      const token = newToken();
      await ctx.trx
        .updateTable("credential_tokens")
        .set({ used_at: now })
        .where("user_id", "=", p.userId)
        .where("kind", "=", "email_verify")
        .where("used_at", "is", null)
        .execute();
      await ctx.trx
        .insertInto("credential_tokens")
        .values({
          id: newId(),
          user_id: p.userId,
          kind: "email_verify",
          token_hash: hashToken(token),
          target_email: p.email,
          issued_in_organization_id: null,
          created_by: null,
          expires_at: new Date(now.getTime() + LINK_TTL_MS),
          used_at: null,
          created_at: now,
        })
        .execute();
      await deps.email.send({
        to: p.email,
        ...templates.emailVerify({ link: `${deps.appOrigin}/xac-nhan-email?token=${token}` }),
      });
      // The current address is told about the request (FR-016b) without the new address or the link.
      if (u.email)
        await deps.email.send({
          to: u.email,
          ...templates.securityNotice({
            title: "Yêu cầu đổi email",
            body: "Có yêu cầu đổi email đăng nhập của tài khoản bạn. Email cũ vẫn dùng được cho tới khi email mới được xác nhận.",
            link: `${deps.appOrigin}/ca-nhan`,
          }),
        });
    },
  });

  registerJob({
    name: "security_notice.email",
    tenantScoped: false,
    systemActors: ["identity"],
    /** `alsoTo`: the previous address when the account e-mail was changed (security review L2). */
    payload: z.object({ userId: z.uuid(), notificationId: z.uuid(), alsoTo: z.email().optional() }),
    async handler(ctx, p) {
      await setUserContext(ctx.trx, p.userId);
      const n = await ctx.trx
        .selectFrom("security_notifications")
        .select(["event_type", "email_sent_at"])
        .where("id", "=", p.notificationId)
        .executeTakeFirst();
      const u = await ctx.trx
        .selectFrom("users")
        .select("email")
        .where("id", "=", p.userId)
        .executeTakeFirst();
      if (!n || n.email_sent_at || !u?.email) return;
      if (!deps.email) throw new Error("email sender not configured");
      const text = NOTICE_TEXT[n.event_type] ?? {
        title: "Thay đổi bảo mật",
        body: "Tài khoản của bạn vừa có thay đổi liên quan đến bảo mật.",
      };
      const message = templates.securityNotice({ ...text, link: `${deps.appOrigin}/ca-nhan` });
      await deps.email.send({ to: u.email, ...message });
      if (p.alsoTo && p.alsoTo !== u.email) await deps.email.send({ to: p.alsoTo, ...message });
      await ctx.trx
        .updateTable("security_notifications")
        .set({ email_sent_at: deps.now() })
        .where("id", "=", p.notificationId)
        .execute();
    },
  });
}
