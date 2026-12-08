# Contract nội bộ `LibraryQuery` (003 → 004, 005, 007, 010)

**Ngày:** 2026-12-08. Interface công khai trong `apps/api/src/modules/library/index.ts`. Chỉ đọc. Thân gọi hàm SQL
`SECURITY DEFINER` (data-model §4), nên lọc tenant / trạng thái / mức bằng chứng xảy ra ở tầng dữ liệu (Hiến chương VI kênh 6).

```ts
type Purpose = "ui" | "ai";            // "ai": chỉ mức A–C (D-43)
interface ProfileFilters {             // thuộc tính khái quát — KHÔNG định danh trẻ, KHÔNG chẩn đoán (FR-062)
  masteredSkillCodes?: string[];
  currentSupportLevel?: SupportLevelCode;
  communicationModalities?: Modality[];
  interestCategories?: InterestCategory[];   // nhóm sở thích của 002
  supportNeedTags?: string[];                // thẻ thư viện (nhóm 002)
  settings?: ("CENTER_1_1" | "CENTER_GROUP" | "HOME")[];
  availableMaterials?: string[];
  domainCodes?: DomainCode[];
}
interface LibraryRef { code: string; version: number; kind: ItemKind; title: string;
  evidenceLevel: "A" | "B" | "C" | "D"; sources: SourceRef[]; status: VersionStatus; library: "global" | "org" }

interface LibraryQuery {
  findGoals(ctx: TenantCtx, f: ProfileFilters, opts: { purpose: Purpose; limit?: number }): Promise<GoalMatch[]>;
  prerequisitesOf(ctx: TenantCtx, code: string, mastered?: string[]): Promise<PrerequisiteStatus[]>; // REQUIRED|SUPPORTIVE + mastered|no_data
  findActivities(ctx: TenantCtx, goalCode: string, f: ProfileFilters, opts: { purpose: Purpose }): Promise<ActivityMatch[]>;
  explain(ctx: TenantCtx, ref: { code: string; version: number }, f: ProfileFilters): Promise<Explanation>;
  missingInputs(f: ProfileFilters): MissingInput[];          // trường trống làm giảm độ tin cậy
  getVersion(ctx: TenantCtx, code: string, version: number): Promise<VersionSnapshot>;  // cho IEP, kể cả Deprecated (cờ)
  measurementOf(ctx: TenantCtx, goalCode: string, version: number): Promise<MeasurementDefinition>; // 005/007
  listVersionEventsSince(ctx: TenantCtx, afterId: bigint): Promise<VersionEvent[]>;      // 004 cảnh báo IEP
}
```

## Quy tắc

1. `findGoals`/`findActivities` chỉ trả phiên bản **Published** của thư viện chung (không bị tổ chức ẩn) + thư viện riêng của
   tổ chức trong `ctx` trong phạm vi chia sẻ của người gọi; `purpose = "ai"` loại mức D.
2. Kết quả rỗng có `reason: "no_published_match"`; 003 không tự tạo nội dung (FR-064).
3. `GoalMatch`/`ActivityMatch` = `LibraryRef` + `matchedOn` (kỹ năng nền đã đạt, phương thức, sở thích, nhu cầu hỗ trợ, bối cảnh)
   + `warnings` (kỹ năng nền REQUIRED chưa có dữ liệu, cần chuyên gia chuyên ngành). Hoạt động gắn `unsuitable` với thẻ nhu cầu
   trong bộ lọc bị loại.
4. Kỹ năng nền là cảnh báo, không chặn (FR-005).
5. `VersionSnapshot` bất biến; `MeasurementDefinition` phân biệt `NO_OPPORTUNITY`, `NOT_ATTEMPTED`, `REFUSED` với 0.
6. Không phương thức ghi. Mọi thay đổi IEP do 004 quyết định khi đọc `listVersionEventsSince`.
7. Test hợp đồng: Published-only, A–C khi AI, tenant, ẩn mục chung, loại `unsuitable`, kết quả rỗng có lý do, phiên bản bất biến.
