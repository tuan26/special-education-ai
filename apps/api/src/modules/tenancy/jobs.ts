import { z } from "zod";
import { registerJob, templates, type EmailSender } from "../platform/index.ts";
import { hashToken, newToken } from "./tokens.ts";

const ROLE_LABEL: Record<string, string> = {
  owner: "Chủ trung tâm",
  branch_manager: "Quản lý chi nhánh",
  specialist: "Chuyên gia",
  teacher: "Giáo viên",
  parent: "Phụ huynh",
  admin_staff: "Nhân viên hành chính",
};

/** Email invitation delivery (T046): the link token is generated here; the API only stored a random placeholder. */
export function registerTenancyJobs(deps: { email: EmailSender | null; appOrigin: string; now: () => Date }) {
  registerJob({
    name: "invitation.deliver",
    tenantScoped: true,
    systemActors: ["tenancy"],
    payload: z.object({ invitationId: z.uuid() }),
    async handler(ctx, p) {
      if (!deps.email) throw new Error("email sender not configured");
      const inv = await ctx.trx
        .selectFrom("invitations")
        .selectAll()
        .where("id", "=", p.invitationId)
        .executeTakeFirst();
      const now = deps.now();
      if (
        !inv ||
        inv.kind !== "email_invite" ||
        !inv.email ||
        inv.used_at ||
        inv.revoked_at ||
        inv.expires_at.getTime() <= now.getTime()
      )
        return;
      const org = await ctx.trx
        .selectFrom("organizations")
        .select("display_name")
        .where("id", "=", inv.organization_id)
        .executeTakeFirstOrThrow();
      const token = newToken();
      await ctx.trx
        .updateTable("invitations")
        .set({ token_hash: hashToken(token) })
        .where("id", "=", inv.id)
        .execute();
      const roles = (inv.intended_roles as { role: string }[]).map((r) => ROLE_LABEL[r.role] ?? r.role);
      await deps.email.send({
        to: inv.email,
        ...templates.invitation({
          orgName: org.display_name,
          roleLabel: [...new Set(roles)].join(", "),
          link: `${deps.appOrigin}/kich-hoat?token=${token}`,
        }),
      });
    },
  });
}
