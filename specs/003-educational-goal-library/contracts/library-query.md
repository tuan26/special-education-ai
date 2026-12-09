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
  targetSkillCodes?: string[];               // kỹ năng cần dạy (tìm theo kỹ năng)
}
interface LibraryRef { code: string; version: number; kind: ItemKind; title: string;
  evidenceLevel: "A" | "B" | "C" | "D"; sources: SourceRef[]; status: VersionStatus; library: "global" | "org";
  applicability: Applicability;              // điều kiện áp dụng có cấu trúc + "không áp dụng khi" (FR-008)
  safety: { codes: string[]; notes: string; stopConditions: string[] };   // lưu ý an toàn + điều kiện dừng (FR-015)
  limitations: string; specialistRequired: ("OT" | "SLP" | "BEHAVIOR")[] }
type Fit = "match" | "insufficient_data";    // khớp đủ dữ liệu / chưa đủ dữ liệu để kết luận (KHÔNG phải "không phù hợp")
interface MatchResult<T> { items: T[]; reason?: "no_published_match";
  excluded: { unsuitable: number; hiddenByOrg: number };  // đếm mục bị loại vì "không phù hợp" — tách khỏi thiếu dữ liệu
  missingInputs: MissingInput[] }

interface LibraryQuery {
  findGoals(ctx: TenantCtx, f: ProfileFilters, opts: { purpose: Purpose; limit?: number }): Promise<MatchResult<GoalMatch>>;
  prerequisitesOf(ctx: TenantCtx, code: string, mastered?: string[]): Promise<PrerequisiteStatus[]>; // REQUIRED|SUPPORTIVE + mastered|no_data
  findActivities(ctx: TenantCtx, target: { goalCode?: string; skillCode?: string }, f: ProfileFilters, opts: { purpose: Purpose }): Promise<MatchResult<ActivityMatch>>;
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
   + `warnings` (kỹ năng nền REQUIRED chưa có dữ liệu, cần chuyên gia chuyên ngành) + `fit`. Hoạt động gắn `unsuitable` với thẻ
   nhu cầu trong bộ lọc bị loại và được đếm ở `excluded.unsuitable`.
4. Kỹ năng nền là cảnh báo, không chặn (FR-005).
5. `VersionSnapshot` bất biến; `MeasurementDefinition` phân biệt `NO_OPPORTUNITY`, `NOT_ATTEMPTED`, `REFUSED` với 0.
6. Không phương thức ghi. Mọi thay đổi IEP do 004 quyết định khi đọc `listVersionEventsSince`.
7. Test hợp đồng: Published-only, A–C khi AI, tenant, ẩn mục chung, loại `unsuitable`, kết quả rỗng có lý do, phiên bản bất biến,
   quy tắc 8–12.
8. **Thiếu dữ liệu ≠ không phù hợp** (founder 2026-12-08 mục IV). Mục chỉ bị loại khi có thẻ `unsuitable` khớp bộ lọc. Khi bộ lọc
   thiếu trường mà điều kiện áp dụng của mục cần (ví dụ phương thức giao tiếp), mục vẫn trả về với `fit = "insufficient_data"` và
   `matchedOn` ghi rõ trường chưa kiểm được; `missingInputs` liệt kê trường thiếu. Không bao giờ coi "không biết" là "không phù hợp".
9. **Không suy diễn từ chẩn đoán**: không có tham số chẩn đoán; `fit = "match"` chỉ dựa trên thuộc tính khái quát của bộ lọc.
10. **Không dùng cho đề xuất mới**: Draft, Review Requested, Approved-chưa-công-bố, Deprecated, Archived không bao giờ có trong
    `findGoals`/`findActivities`/`explain` cho mục chưa tham chiếu. `getVersion`/`measurementOf` trả được bản Deprecated **chỉ** để
    đọc IEP đã tham chiếu (cờ `deprecated: true` + lý do); 004/010 không được dùng kết quả này để đề xuất mới.
11. **Mức D**: `purpose = "ai"` loại mức D ở tầng dữ liệu (D-43). `purpose = "ui"` trả được mục D của chính tổ chức với nhãn
    `evidenceLevel = "D"` để chuyên gia **tự chọn** vào IEP. Dữ liệu quan sát đã xác nhận của trẻ (005) trên mục tiêu/hoạt động mức
    D vẫn được 004/007/010 dùng để **đánh giá tiến bộ của trẻ đó**; nội dung mức D không bao giờ được trích làm bằng chứng chuyên
    môn hay nguồn kiến thức cho gợi ý AI (`VersionSnapshot.evidenceLevel = "D"` → `scientificEvidence: false`).
12. **Đủ điều kiện cho AI** = Published + A–C + không bị tổ chức ẩn + không bị ngừng dùng khẩn cấp + (nếu gắn cờ chuyên ngành) có
    quyết định của kiểm định viên chuyên ngành. Mỗi kết quả luôn kèm mã, phiên bản, mức bằng chứng, nguồn, điều kiện áp dụng, lưu ý
    an toàn (FR-065).
