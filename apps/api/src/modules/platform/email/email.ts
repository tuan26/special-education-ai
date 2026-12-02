import nodemailer from "nodemailer";

/**
 * EmailSender adapter (T046, R-26 pending provider decision). Default: SMTP (Mailpit in development).
 * Templates contain no passwords, codes for other people, or child data (FR-016b).
 */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}
export interface EmailSender {
  send(msg: EmailMessage): Promise<void>;
}

export function smtpEmailSender(opts: {
  host: string;
  port: number;
  from: string;
  user?: string;
  pass?: string;
  secure?: boolean;
}): EmailSender {
  const transport = nodemailer.createTransport({
    host: opts.host,
    port: opts.port,
    secure: opts.secure ?? false,
    ...(opts.user ? { auth: { user: opts.user, pass: opts.pass ?? "" } } : {}),
  });
  return {
    send: async (m) =>
      void (await transport.sendMail({ from: opts.from, to: m.to, subject: m.subject, text: m.text })),
  };
}

/** Test adapter: keeps messages in memory. */
export function memoryEmailSender(): EmailSender & { outbox: EmailMessage[] } {
  const outbox: EmailMessage[] = [];
  return { outbox, send: async (m) => void outbox.push(m) };
}

const FOOTER = "\n\n— Hệ thống Giáo dục Đặc biệt\nĐây là email tự động, vui lòng không trả lời.";

export const templates = {
  invitation: (p: { orgName: string; link: string; roleLabel: string }) => ({
    subject: `Lời mời tham gia ${p.orgName}`,
    text: `Xin chào,\n\nBạn được mời tham gia ${p.orgName} với vai trò ${p.roleLabel}.\nMở liên kết sau để kích hoạt tài khoản (có hiệu lực 7 ngày, dùng một lần):\n\n${p.link}\n\nNếu bạn không chờ lời mời này, hãy bỏ qua email.${FOOTER}`,
  }),
  passwordReset: (p: { link: string }) => ({
    subject: "Đặt lại mật khẩu",
    text: `Xin chào,\n\nChúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn.\nMở liên kết sau trong 30 phút để đặt mật khẩu mới (dùng một lần):\n\n${p.link}\n\nNếu không phải bạn yêu cầu, hãy bỏ qua email này; mật khẩu hiện tại vẫn giữ nguyên.${FOOTER}`,
  }),
  emailVerify: (p: { link: string }) => ({
    subject: "Xác nhận địa chỉ email",
    text: `Xin chào,\n\nHãy mở liên kết sau trong 30 phút để xác nhận email này cho tài khoản của bạn (dùng một lần):\n\n${p.link}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này.${FOOTER}`,
  }),
  unlock: (p: { link: string }) => ({
    subject: "Mở khóa đăng nhập",
    text: `Xin chào,\n\nTài khoản của bạn tạm bị khóa đăng nhập do có nhiều lần nhập sai mật khẩu từ nhiều nơi.\nNếu đó là bạn, mở liên kết sau trong 30 phút để mở khóa:\n\n${p.link}\n\nNếu không phải bạn, hãy đổi mật khẩu sau khi đăng nhập và kiểm tra danh sách phiên đăng nhập.${FOOTER}`,
  }),
  securityNotice: (p: { title: string; body: string; link: string }) => ({
    subject: `Thông báo bảo mật: ${p.title}`,
    text: `Xin chào,\n\n${p.body}\n\nNếu đây không phải do bạn thực hiện, hãy đăng nhập và đăng xuất các phiên lạ tại: ${p.link}\nhoặc liên hệ ngay quản lý trung tâm.${FOOTER}`,
  }),
};
