import type { DevelopmentDomain } from "@sea/contracts";
import type { Transaction } from "kysely";
import type { DB } from "../../../db/types.ts";
import { NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import { assertProcessing } from "../../consent/index.ts";
import { assertStudentLevel } from "../access/assert.ts";
import { recordStudentView } from "../access/view-marks.ts";
import { assertCan, inStudentTx, isoDate, todayOf, VersionConflictError } from "../core/tx.ts";
import { appendTimelineEvent } from "../timeline/timeline.ts";
import { isLeadSpecialist } from "./external-assessments.ts";
import { auditStudent, writeRevision } from "./revisions.ts";
import { type Deps, type Meta, iso } from "./tx.ts";

/**
 * Development profile (T104, FR-038, FR-041 → FR-044, FR-046): 9 domains with stable codes; every save is a new
 * version (revision + `version` + 1, optimistic lock → 409 version_conflict); a source from the manual list is
 * mandatory whenever there is information (N1/N6/SYSTEM are refused, also by a CHECK); the state is explicit
 * ("Chưa có thông tin" by default, never guessed). Only the LEAD specialist edits domains (FR-044, `profile.edit_domains`)
 * and consent M1 must be granted. Each save emits `student.profile.updated` (S2) in the same transaction.
 */
type DomainInput = {
  dataState: "has_data" | "unknown" | "not_assessed" | "no_data";
  currentDescription?: string | undefined;
  doesWell?: string | undefined;
  difficulties?: string | undefined;
  sourceCode?: string | undefined;
  recordedOn?: string | undefined;
  version: number;
};

export async function loadDomains(trx: Transaction<DB>, studentId: string): Promise<DevelopmentDomain[]> {
  const catalog = await trx
    .selectFrom("development_domains")
    .select(["code"])
    .orderBy("sort_order")
    .execute();
  const rows = await trx
    .selectFrom("development_profile_domains as d")
    .leftJoin("users as u", "u.id", "d.updated_by")
    .select([
      "d.domain_code",
      "d.data_state",
      "d.current_description",
      "d.does_well",
      "d.difficulties",
      "d.source_code",
      "d.recorded_on",
      "d.updated_at",
      "d.version",
      "u.display_name",
    ])
    .where("d.student_id", "=", studentId)
    .execute();
  const by = new Map(rows.map((r) => [r.domain_code, r]));
  return catalog.map(({ code }) => {
    const r = by.get(code);
    if (!r) return { domainCode: code as DevelopmentDomain["domainCode"], dataState: "no_data", version: 0 };
    return {
      domainCode: code as DevelopmentDomain["domainCode"],
      dataState: r.data_state as DevelopmentDomain["dataState"],
      ...(r.current_description ? { currentDescription: r.current_description } : {}),
      ...(r.does_well ? { doesWell: r.does_well } : {}),
      ...(r.difficulties ? { difficulties: r.difficulties } : {}),
      ...(r.source_code ? { sourceCode: r.source_code as NonNullable<DevelopmentDomain["sourceCode"]> } : {}),
      ...(r.recorded_on ? { recordedOn: isoDate(r.recorded_on)! } : {}),
      ...(r.display_name ? { updatedByName: r.display_name } : {}),
      updatedAt: iso(r.updated_at)!,
      version: r.version,
    };
  });
}

export async function getDevelopmentProfile(deps: Deps, ctx: TenantContext, studentId: string) {
  if (!can(ctx, "profile.read").allowed) throw NotFoundError();
  await assertStudentLevel(deps.db, ctx, studentId, "S2");
  return inStudentTx(deps, ctx, async (trx) => {
    const domains = await loadDomains(trx, studentId);
    await recordStudentView(trx, ctx, { studentId, section: "development", now: deps.clock.now() });
    return {
      domains,
      canEdit: can(ctx, "profile.edit_domains").allowed && (await isLeadSpecialist(trx, ctx, studentId)),
    };
  });
}

export async function updateDevelopmentDomain(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  domainCode: string,
  input: DomainInput,
  meta: Meta,
): Promise<DevelopmentDomain> {
  assertCan(ctx, "profile.edit_domains");
  await assertStudentLevel(deps.db, ctx, studentId, "S2");
  const hasText = !!(input.currentDescription || input.doesWell || input.difficulties);
  if (input.dataState === "has_data" && !hasText)
    throw ValidationError([{ path: "currentDescription", message: "Nhập mô tả hiện trạng" }]);
  if ((input.dataState === "has_data" || hasText) && !input.sourceCode)
    throw ValidationError([{ path: "sourceCode", message: "Chọn nguồn thông tin" }]);
  if (input.recordedOn && input.recordedOn > todayOf(deps.clock.now()))
    throw ValidationError([{ path: "recordedOn", message: "Ngày ghi nhận không được sau hôm nay" }]);
  await assertProcessing(deps.db, ctx, studentId, "M1_EDUCATION_RECORD");
  return inStudentTx(deps, ctx, async (trx) => {
    if (!(await isLeadSpecialist(trx, ctx, studentId))) throw NotFoundError();
    const domain = await trx
      .selectFrom("development_domains")
      .select("code")
      .where("code", "=", domainCode)
      .executeTakeFirst();
    if (!domain) throw NotFoundError();
    const current = await trx
      .selectFrom("development_profile_domains")
      .select(["id", "version"])
      .where("student_id", "=", studentId)
      .where("domain_code", "=", domainCode)
      .forUpdate()
      .executeTakeFirst();
    if ((current?.version ?? 0) !== input.version) throw VersionConflictError();
    const values = {
      data_state: input.dataState,
      current_description: input.currentDescription || null,
      does_well: input.doesWell || null,
      difficulties: input.difficulties || null,
      source_code: input.sourceCode ?? null,
      recorded_on: input.recordedOn ?? todayOf(deps.clock.now()),
      updated_by: ctx.userId,
    };
    const id = current?.id ?? newId();
    const version = (current?.version ?? 0) + 1;
    if (current)
      await trx
        .updateTable("development_profile_domains")
        .set({ ...values, version })
        .where("id", "=", id)
        .where("version", "=", current.version)
        .execute();
    else
      await trx
        .insertInto("development_profile_domains")
        .values({
          id,
          organization_id: ctx.organizationId,
          student_id: studentId,
          domain_code: domainCode,
          ...values,
        })
        .execute();
    await writeRevision(trx, ctx, {
      studentId,
      targetType: "development_domain",
      targetId: id,
      revisionNo: version,
      sensitivity: "S2",
      sourceCode: values.source_code,
      snapshot: {
        domainCode,
        dataState: values.data_state,
        currentDescription: values.current_description,
        doesWell: values.does_well,
        difficulties: values.difficulties,
        sourceCode: values.source_code,
        recordedOn: values.recorded_on,
      },
    });
    await auditStudent(trx, ctx, meta, "student.profile.domain_updated", studentId, {
      domain: domainCode,
      status: input.dataState,
      version,
    });
    await appendTimelineEvent(trx, ctx, {
      type: "student.profile.updated",
      studentId,
      occurredOn: values.recorded_on,
      source: values.source_code ?? "SYSTEM",
      refType: "development_domain",
      refId: id,
      domainCode,
      params: { itemKind: "development_domain", domainCode },
    });
    return (await loadDomains(trx, studentId)).find((d) => d.domainCode === domainCode)!;
  });
}
