import { type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import { assertStudentLevel } from "../access/assert.ts";
import { recordStudentView } from "../access/view-marks.ts";
import {
  normalizeDisplayName,
  normalizeEmail,
  normalizePhoneVN,
  normalizeVietnameseName,
} from "../core/normalize.ts";
import {
  assertCan,
  ConflictError,
  inStudentTx,
  InvalidTransitionError,
  mayEditWithdrawn,
} from "../core/tx.ts";

/**
 * Guardians and basic relationships (T049, FR-010 → FR-012). A new relationship is always `unverified`
 * (verification is US3, Lane B); at most one active primary contact per child (unique index + service).
 * Reuse suggestions (FR-011) are limited to the caller's scope; outside it only a boolean is returned.
 */
type Deps = Pick<ServiceDeps, "db" | "clock">;
type Meta = { ip: string; requestId: string };
type RelationType = "mother" | "father" | "grandparent" | "sibling" | "legal_guardian" | "other_caregiver";

export interface NewGuardian {
  fullName: string;
  phone: string;
  email?: string | undefined;
  address?: string | undefined;
  contactNote?: string | undefined;
}

export interface RelationshipInput {
  guardianId?: string | undefined;
  guardian?: NewGuardian | undefined;
  relationType: RelationType;
  hasConsentAuthority: boolean;
  mayBeContacted: boolean;
  isPrimaryContact: boolean;
}

export interface GuardianRelationshipView {
  id: string;
  guardian: { id: string; fullName: string; phone?: string; email?: string };
  relationType: RelationType;
  hasConsentAuthority: boolean;
  mayBeContacted: boolean;
  isPrimaryContact: boolean;
  status: "active" | "restricted" | "ended";
  verificationStatus: "unverified" | "verified";
  verifiedAt?: string;
  verifiedByName?: string;
  version: number;
  accountLinks: {
    id: string;
    status: "pending" | "verified" | "rejected" | "revoked";
    accountName: string;
  }[];
}

/** A guardian id given by the client must be visible to the caller (RLS `app_guardian_visible`), else 404. */
export async function resolveGuardianForLink(trx: Transaction<DB>, guardianId: string): Promise<string> {
  const g = await trx.selectFrom("guardians").select("id").where("id", "=", guardianId).executeTakeFirst();
  if (!g) throw NotFoundError();
  return g.id;
}

function prepareGuardian(g: NewGuardian) {
  const fullName = normalizeDisplayName(g.fullName);
  const phone = normalizePhoneVN(g.phone);
  if (!phone)
    throw ValidationError([{ path: "guardian.phone", message: "Số điện thoại Việt Nam không hợp lệ" }]);
  let email: string | null = null;
  if (g.email !== undefined) {
    email = normalizeEmail(g.email);
    if (!email) throw ValidationError([{ path: "guardian.email", message: "Email không hợp lệ" }]);
  }
  if (fullName.length < 1 || fullName.length > 120)
    throw ValidationError([{ path: "guardian.fullName", message: "Họ tên không hợp lệ" }]);
  return { fullName, nameSearch: normalizeVietnameseName(fullName), phone, email };
}

/** Inserts (guardian if new +) relationship + audit, inside the caller's transaction. Returns the relationship id. */
export async function insertGuardianRelationship(
  trx: Transaction<DB>,
  ctx: TenantContext,
  meta: Meta,
  child: { studentId: string; branchId: string },
  input: RelationshipInput,
): Promise<string> {
  let guardianId = input.guardianId;
  if (guardianId) {
    await resolveGuardianForLink(trx, guardianId);
  } else if (input.guardian) {
    const g = prepareGuardian(input.guardian);
    guardianId = newId();
    // No RETURNING: the new guardian is not visible until it is related to a child (RLS app_guardian_visible).
    await trx
      .insertInto("guardians")
      .values({
        id: guardianId,
        organization_id: ctx.organizationId,
        full_name: g.fullName,
        name_search: g.nameSearch,
        phone_e164: g.phone,
        email: g.email,
        address: input.guardian.address ?? null,
        contact_note: input.guardian.contactNote ?? null,
        created_by: ctx.userId,
      })
      .execute();
  } else {
    throw ValidationError([
      { path: "guardian", message: "Chọn người giám hộ đã có hoặc nhập người giám hộ mới" },
    ]);
  }
  const existing = await trx
    .selectFrom("guardian_relationships")
    .select("id")
    .where("student_id", "=", child.studentId)
    .where("guardian_id", "=", guardianId)
    .where("status", "<>", "ended")
    .executeTakeFirst();
  if (existing) throw ConflictError("Người giám hộ này đã được liên kết với trẻ");
  if (input.isPrimaryContact)
    await trx
      .updateTable("guardian_relationships")
      .set({ is_primary_contact: false, version: sql`version + 1` })
      .where("student_id", "=", child.studentId)
      .where("is_primary_contact", "=", true)
      .execute();
  const id = newId();
  await trx
    .insertInto("guardian_relationships")
    .values({
      id,
      organization_id: ctx.organizationId,
      student_id: child.studentId,
      guardian_id: guardianId,
      relation_type: input.relationType,
      has_consent_authority: input.hasConsentAuthority,
      may_be_contacted: input.mayBeContacted,
      is_primary_contact: input.isPrimaryContact,
      verification_status: "unverified",
      recorded_by: ctx.userId,
    })
    .execute();
  await recordAudit(trx, {
    organizationId: ctx.organizationId,
    branchId: child.branchId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "guardian.relationship.created",
    targetType: "student",
    targetId: child.studentId,
    outcome: "success",
    after: {
      relationshipId: id,
      guardianId,
      relationType: input.relationType,
      verificationStatus: "unverified",
    },
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  return id;
}

async function loadRelationships(
  trx: Transaction<DB>,
  studentId: string,
  onlyId?: string,
): Promise<GuardianRelationshipView[]> {
  let q = trx
    .selectFrom("guardian_relationships as r")
    .innerJoin("guardians as g", "g.id", "r.guardian_id")
    .leftJoin("users as vu", "vu.id", "r.verified_by")
    .select([
      "r.id",
      "r.relation_type",
      "r.has_consent_authority",
      "r.may_be_contacted",
      "r.is_primary_contact",
      "r.status",
      "r.verification_status",
      "r.verified_at",
      "r.version",
      "vu.display_name as verified_by_name",
      "g.id as guardian_id",
      "g.full_name",
      "g.phone_e164",
      "g.email",
    ])
    .where("r.student_id", "=", studentId)
    .orderBy("r.is_primary_contact", "desc")
    .orderBy("r.created_at");
  if (onlyId) q = q.where("r.id", "=", onlyId);
  const rows = await q.execute();
  const links = rows.length
    ? await trx
        .selectFrom("guardian_account_links as l")
        .innerJoin("memberships as m", "m.id", "l.membership_id")
        .innerJoin("users as u", "u.id", "m.user_id")
        .select(["l.id", "l.relationship_id", "l.status", "u.display_name"])
        .where(
          "l.relationship_id",
          "in",
          rows.map((r) => r.id),
        )
        .orderBy("l.created_at")
        .execute()
    : [];
  return rows.map((r) => ({
    id: r.id,
    guardian: {
      id: r.guardian_id,
      fullName: r.full_name,
      phone: r.phone_e164,
      ...(r.email ? { email: r.email } : {}),
    },
    relationType: r.relation_type as RelationType,
    hasConsentAuthority: r.has_consent_authority,
    mayBeContacted: r.may_be_contacted,
    isPrimaryContact: r.is_primary_contact,
    status: r.status as GuardianRelationshipView["status"],
    verificationStatus: r.verification_status as GuardianRelationshipView["verificationStatus"],
    ...(r.verified_at ? { verifiedAt: new Date(r.verified_at).toISOString() } : {}),
    ...(r.verified_by_name ? { verifiedByName: r.verified_by_name } : {}),
    version: r.version,
    accountLinks: links
      .filter((l) => l.relationship_id === r.id)
      .map((l) => ({
        id: l.id,
        status: l.status as GuardianRelationshipView["accountLinks"][number]["status"],
        accountName: l.display_name,
      })),
  }));
}

/** POST /students/{id}/guardians (FR-010 → FR-012). */
export async function addGuardianToStudent(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  input: RelationshipInput,
  meta: Meta,
): Promise<GuardianRelationshipView> {
  assertCan(ctx, "guardian.manage");
  await assertStudentLevel(deps.db, ctx, studentId, "S1");
  return inStudentTx(deps, ctx, async (trx) => {
    const s = await trx
      .selectFrom("students")
      .select(["current_branch_id", "enrollment_status"])
      .where("id", "=", studentId)
      .executeTakeFirst();
    if (!s) throw NotFoundError();
    if (s.enrollment_status === "merged" || (s.enrollment_status === "withdrawn" && !mayEditWithdrawn(ctx)))
      throw InvalidTransitionError("Hồ sơ chỉ đọc");
    const id = await insertGuardianRelationship(
      trx,
      ctx,
      meta,
      { studentId, branchId: s.current_branch_id },
      input,
    );
    return (await loadRelationships(trx, studentId, id))[0]!;
  });
}

export type GuardiansView =
  GuardianRelationshipView[] | { primaryContactName: string | null; hasRestrictedGuardian: boolean };

/** GET /students/{id}/guardians: S1 → relationships; assigned teacher → primary contact name + restricted flag. */
export async function listGuardians(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
): Promise<GuardiansView> {
  if (ctx.activeRole === "teacher") {
    await assertStudentLevel(deps.db, ctx, studentId, "S2");
    return inStudentTx(deps, ctx, async (trx) => {
      const r = (
        await sql<{ primary_contact_name: string | null; has_restricted_guardian: boolean }>`
          select * from students_teacher_contact(${studentId}::uuid)`.execute(trx)
      ).rows[0];
      return {
        primaryContactName: r?.primary_contact_name ?? null,
        hasRestrictedGuardian: r?.has_restricted_guardian ?? false,
      };
    });
  }
  assertCan(ctx, "student.read_admin");
  await assertStudentLevel(deps.db, ctx, studentId, "S1");
  return inStudentTx(deps, ctx, async (trx) => {
    const list = await loadRelationships(trx, studentId);
    await recordStudentView(trx, ctx, { studentId, section: "guardians", now: deps.clock.now() });
    return list;
  });
}

/** POST /guardians/lookup (FR-011): in-scope matches with contact; otherwise only "exists in the organization". */
export async function lookupGuardians(
  deps: Deps,
  ctx: TenantContext,
  input: { phone?: string | undefined; email?: string | undefined; name?: string | undefined },
) {
  assertCan(ctx, "guardian.manage");
  const phone = input.phone !== undefined ? normalizePhoneVN(input.phone) : null;
  const email = input.email !== undefined ? normalizeEmail(input.email) : null;
  // LIKE metacharacters are stripped from the search key before the length check (T197).
  const name = input.name !== undefined ? normalizeVietnameseName(input.name).replace(/[%_\\]/g, "") : null;
  if (input.phone !== undefined && !phone)
    throw ValidationError([{ path: "phone", message: "Số điện thoại Việt Nam không hợp lệ" }]);
  if (input.email !== undefined && !email)
    throw ValidationError([{ path: "email", message: "Email không hợp lệ" }]);
  if (input.name !== undefined && (!name || name.length < 2))
    throw ValidationError([{ path: "name", message: "Nhập ít nhất 2 ký tự" }]);
  // Per-guardian visibility is decided by RLS (`app_guardian_visible`): only guardians of children seen at S1.
  return inStudentTx(deps, ctx, async (trx) => {
    const visible = await trx
      .selectFrom("guardians")
      .select(["id", "full_name", "phone_e164", "email"])
      .where((eb) =>
        eb.or([
          ...(phone ? [eb("phone_e164", "=", phone)] : []),
          ...(email ? [eb("email", "=", email)] : []),
          // T197: name search is in-scope only (RLS above).
          ...(name ? [eb("name_search", "like", `%${name}%`)] : []),
        ]),
      )
      .orderBy("full_name")
      .limit(10)
      .execute();
    // Only an exact phone/email may reveal "already in the organization" (FR-011); a name never does.
    const exists =
      phone || email
        ? (await sql<{ e: boolean }>`select guardians_exist_in_org(${phone}, ${email}) as e`.execute(trx))
            .rows[0]?.e
        : false;
    return {
      inScope: visible.map((g) => ({
        id: g.id,
        fullName: g.full_name,
        phone: g.phone_e164,
        ...(g.email ? { email: g.email } : {}),
      })),
      existsOutOfScope: visible.length === 0 && exists === true,
    };
  });
}
