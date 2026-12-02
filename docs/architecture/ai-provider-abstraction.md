# AI Provider Abstraction

**Ngày:** 2026-12-02 · **Trạng thái:** thiết kế kiến trúc (D-04, D-08 đã duyệt). Triển khai ở feature
006 (STT, trích xuất) và 010 (báo cáo, đề xuất IEP, phân tích tiến bộ). **Chưa có code.**
Liên quan: Hiến chương III, VI, X, XI; `docs/business/ai-evaluation-plan.md`.

## 1. Mục tiêu

1. Mỗi **loại tác vụ** AI chọn provider/model riêng bằng cấu hình, dựa trên benchmark.
2. Đổi provider hoặc model **không sửa nghiệp vụ lõi**.
3. Mọi đầu ra AI là **bản nháp**, phải qua kiểm tra schema, kiểm tra quy tắc nghiệp vụ và con người duyệt.
4. Tách biệt tenant, giảm thiểu dữ liệu, quota và đo chi phí theo từng tổ chức × loại tác vụ.
5. Hệ thống vẫn chạy khi AI lỗi hoặc hết quota (nhập thủ công).

## 2. Năm loại tác vụ

| Task type | Feature | Đầu vào (đã giảm thiểu) | Đầu ra (schema có phiên bản) | Ứng viên model mặc định (chờ benchmark) | Con người duyệt |
|---|---|---|---|---|---|
| `speech_to_text` | 006 | Âm thanh ghi chú, đã cắt khoảng lặng | `Transcript{ text, segments[], confidence }` | Provider STT VN / quốc tế / tự host (E1) | Giáo viên sửa transcript |
| `structured_extraction` | 006 | Transcript + danh sách mục tiêu **đang áp dụng** (mã + mô tả); tên trẻ thay bằng "Trẻ" | `ExtractionResult{ items[{ goalCode, metric, value, supportLevel, evidenceSpan, confidence, uncertain }], unmatched[] }` | Model chi phí thấp (E2) | Giáo viên xác nhận |
| `report_generation` | 008/010 | Số liệu đã xác nhận và đã tổng hợp (không có transcript gốc) | `ReportDraft{ sections[], citations[] }` (mỗi câu chứa số liệu phải trích dẫn nguồn dữ liệu) | Model chi phí thấp; nâng cấp nếu eval yêu cầu | Chuyên gia duyệt trước khi gửi phụ huynh |
| `iep_recommendation` | 010 | Hồ sơ phát triển đã giảm thiểu, kết quả đánh giá, mục tiêu thư viện **đã duyệt** (retrieval) | `IepDraft{ goals[], rationale[], sources[], missingInfo[] }` | Model mạnh hơn (ví dụ Sonnet), chỉ khi eval chứng minh cần | Chuyên gia duyệt từng mục |
| `progress_analysis` | 010 | Chuỗi số liệu tiến bộ **đã tính bằng quy tắc** | `ProgressInsight{ observations[], suggestions[], dataWindow, limitations }` | Model chi phí thấp (chủ yếu diễn giải; xu hướng tính bằng quy tắc) | Chuyên gia duyệt |

Không có tác vụ AI chẩn đoán (Hiến chương I).

## 3. Kiến trúc

```mermaid
graph LR
  subgraph Core["Module nghiệp vụ (sessions, planning, progress…)"]
    UC[Use case]
  end
  subgraph AI["Module ai (độc lập)"]
    GW[AiGateway<br/>submit(task)]
    POL[Policy: quota, consent,<br/>data minimization, tenant]
    RT[Router<br/>task_type → provider/model]
    VAL[Validator<br/>schema + quy tắc nghiệp vụ]
    MET[Metering<br/>AiInvocation, UsageRecord]
  end
  subgraph Adapters["Adapters (thay được)"]
    A1[STT VN]
    A2[STT quốc tế]
    A3[STT tự host<br/>(service Python, tùy chọn)]
    A4[LLM provider A]
    A5[LLM provider B]
    AF[Fake adapter<br/>test/demo]
  end
  UC -- "AiTaskRequest (JSON Schema)" --> GW --> POL --> RT
  RT --> A1 & A2 & A3 & A4 & A5 & AF
  A1 & A2 & A3 & A4 & A5 & AF --> VAL --> MET
  VAL -- "AiTaskResult = BẢN NHÁP" --> UC
```

### 3.1. Contract

- `AiTaskRequest { v, taskType, organizationId, requestedBy, idempotencyKey, input, inputSchemaVersion }`
- `AiTaskResult { v, taskId, status: succeeded|failed|rejected_by_policy|quota_exceeded|invalid_output, output?, outputSchemaVersion, provider, model, usage{ inputTokens?, outputTokens?, audioSeconds? }, costEstimate, latencyMs }`
- Schema đầu vào/đầu ra cho từng `taskType` nằm ở `packages/contracts/ai/` (JSON Schema, có phiên bản). Module lõi chỉ biết contract, không biết provider.

### 3.2. Port và adapter

- `SpeechToTextPort.transcribe(audioRef, opts) → Transcript`
- `StructuredGenerationPort.generate(taskType, input, schema, opts) → unknown` (đầu ra được kiểm tra lại ở `Validator`)
- Mỗi adapter khai báo: `capabilities`, `dataResidency` (VN/quốc tế), `retentionPolicy` (theo điều khoản đã kiểm tra), `pricing` (đơn giá có ngày cập nhật).
- **Service Python (tùy chọn, D-04):** adapter `A3` gọi một service nội bộ qua HTTP với cùng contract. Chỉ triển khai khi benchmark chứng minh có lợi về tổng chi phí sở hữu (§5).

### 3.3. Định tuyến theo tác vụ (cấu hình, không phải code)

```yaml
# ví dụ cấu hình — giá trị thật chọn sau benchmark E1/E2
routes:
  speech_to_text:        { primary: stt_vn_x, fallback: stt_intl_y }
  structured_extraction: { primary: llm_low_cost, escalate_on: [invalid_output_twice] }
  report_generation:     { primary: llm_low_cost }
  iep_recommendation:    { primary: llm_strong }
  progress_analysis:     { primary: llm_low_cost }
```

Có thể ghi đè theo tổ chức (ví dụ tổ chức yêu cầu dữ liệu chỉ ở VN → chỉ dùng adapter `dataResidency = VN`).

### 3.4. Chính sách trước khi gọi (`Policy`)

1. Ngữ cảnh tenant hợp lệ (FR-021a(6)): mỗi yêu cầu thuộc đúng một tổ chức; không gộp dữ liệu nhiều tổ chức.
2. Có sự đồng ý phù hợp của người giám hộ cho mục đích xử lý bằng AI (feature 002/014).
3. Giảm thiểu dữ liệu: loại tên, ngày sinh, chẩn đoán, thông tin gia đình; chỉ gửi trường trong danh sách trắng của `taskType`.
4. Quota của tổ chức × loại tác vụ: cảnh báo 80%; tới 100% thì dừng tác vụ không thiết yếu (Hiến chương X).
5. Provider được phép theo đánh giá pháp lý (bảng D-05) và cấu hình của tổ chức.

### 3.5. Kiểm tra sau khi gọi (`Validator`, Hiến chương XI)

- Đúng schema; nếu sai thì retry tối đa 1 lần, sau đó trả `invalid_output`.
- Quy tắc nghiệp vụ:
  - Mọi số liệu phải xuất hiện trong transcript hoặc trong dữ liệu đầu vào (đối chiếu `evidenceSpan`).
  - `goalCode` phải thuộc danh sách mục tiêu đang áp dụng.
  - Câu báo cáo có số liệu phải có trích dẫn.
  - Không có từ ngữ chẩn đoán hoặc cam kết kết quả (danh sách từ cấm do chuyên gia duyệt).
- Vi phạm quy tắc thì đánh dấu `uncertain` hoặc loại bỏ. Kết quả **không bao giờ** tự ghi vào dữ liệu chính thức.

### 3.6. Đo lường và tách biệt

- `AiInvocation` (tổ chức, task type, provider, model, token/giây âm thanh, chi phí ước tính, độ trễ, kết quả kiểm tra) có RLS tenant.
- Không lưu prompt/đầu ra đầy đủ trong log. Đầu ra nháp lưu trong bảng nghiệp vụ của feature, có RLS.
- Âm thanh xóa sau khi giáo viên xác nhận, hoặc theo chính sách lưu trữ (chờ Q-13, NB-03). Ở nhà cung cấp: dùng chế độ không lưu dữ liệu nếu có, theo điều khoản đã kiểm tra.
- RAG (010, nếu dùng): chỉ mục chỉ chứa nội dung thư viện **đã duyệt**. Nội dung riêng của trung tâm được lọc theo `organization_id`; không đưa dữ liệu trẻ vào chỉ mục dùng chung.

## 4. Chế độ suy giảm (Hiến chương XII)

| Tình huống | Hành vi |
|---|---|
| Provider lỗi hoặc quá thời gian | Thử fallback (nếu được phép theo dữ liệu) → nếu vẫn lỗi thì giữ âm thanh/transcript, báo "AI đang bận", cho nhập thủ công |
| Hết quota | Dừng tác vụ không thiết yếu; ghi chú giọng nói chuyển sang hàng đợi hoặc nhập thủ công; quản lý nhận cảnh báo |
| Đầu ra không hợp lệ | Không hiển thị như dữ liệu; giáo viên nhập thủ công từ transcript |

## 5. Đánh giá STT mã nguồn mở / tự host

Chỉ chọn khi **tổng chi phí sở hữu (TCO), chất lượng và vận hành thực tế** phù hợp. Ứng viên: Whisper
(các bản large/turbo) và PhoWhisper (bản tinh chỉnh tiếng Việt, mã nguồn mở). Chạy bằng runtime tối
ưu (ví dụ faster-whisper), trên CPU của VM sẵn có hoặc trên GPU thuê theo giờ.

| Yếu tố TCO | Cần đo trong E1 |
|---|---|
| Chất lượng | WER tiếng Việt, lỗi số liệu, lỗi thuật ngữ, theo vùng miền và độ ồn |
| Độ trễ | Thời gian xử lý ghi chú 1 phút; có đạt mục tiêu "kết quả trong khoảng 10–20 giây" để không phá trải nghiệm ~60 giây không |
| Chi phí hạ tầng | CPU (dùng VM sẵn có) so với GPU (giá thuê thực tế tại VN/quốc tế), theo khối lượng 1.320 phút/trung tâm/tháng và khi có nhiều trung tâm |
| Vận hành | Cập nhật model, giám sát, mở rộng khi tải tăng đột biến, thời gian founder phải bỏ ra |
| Dữ liệu | Dữ liệu ở trong hạ tầng của dự án, là lợi thế pháp lý (bảng D-05 dòng 7) |

Quyết định chọn STT (gồm phương án tự host) được trình founder sau E1, kèm bảng TCO.
