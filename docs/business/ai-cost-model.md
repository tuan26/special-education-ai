# Mô hình chi phí AI — trung tâm 40 trẻ

**Ngày:** 2026-12-01 · **Trạng thái:** ƯỚC TÍNH CHƯA KIỂM CHỨNG — không dùng làm chi phí đã xác nhận.
Nguồn tính: `docs/business/ai_cost_model.py` (sửa giả định và chạy lại `python3 docs/business/ai_cost_model.py`).
Liên quan: D-08, D-13, D-20; Hiến chương X.

## 1. Giả định đầu vào (đều phải kiểm chứng)

| Giả định | Giá trị | Kiểm chứng bằng |
|---|---|---|
| Số buổi/trẻ/tháng | 20 | Phỏng vấn chi nhánh (Q-01) |
| Ghi chú giọng nói/buổi | 1,5 | Thử nghiệm design partner (R2) |
| Thời lượng ghi âm/ghi chú | 1 phút | Đo thực tế trong R2 |
| Tỷ lệ ghi âm lại | 10% | Đo thực tế trong R2 |
| Token vào/ra mỗi tác vụ | xem bảng §2 | Thực nghiệm E2 (đọc `usage` thực tế từ API) |
| Dự phòng retry + lấy mẫu eval | 10% chi phí LLM | Theo dõi UsageRecord |
| Giá LLM | Bảng giá Anthropic (snapshot 2026-11-03, tra cứu 2026-12-01): Haiku 5.5 0,10/0,50 · Sonnet 5.5 2/10 · Opus 5.5 4/20 USD mỗi triệu token vào/ra | Tra lại bảng giá trước khi chốt |
| Giá STT | 3 kịch bản 0,003 / 0,006 / 0,016 USD/phút — **giá giữ chỗ**, chưa có báo giá | Thực nghiệm E1 + báo giá nhà cung cấp |
| Tỷ giá | 26.000 đ/USD | Cập nhật khi lập ngân sách |
| Giá bán | 59.000–79.000 đ/trẻ/tháng | KPI kinh doanh mục 12 |

Token "ra" đã gồm phần suy luận nội bộ của model. Chưa tính giảm giá từ prompt caching hay xử lý theo lô
(batch); đây là các đòn bẩy giảm chi phí sẽ đo trong thực nghiệm.

## 2. Kết quả tính

### Khối lượng mỗi tháng — trung tâm 40 trẻ

| Chỉ số | Giá trị |
|---|---|
| Buổi học | 800 |
| Lượt ghi nhận bằng giọng nói | 1.200 (+10% ghi lại = 1.320 lượt xử lý) |
| Phút ghi âm gửi STT | 1.320 |
| Phân loại quan sát của phụ huynh (R3) | 160,0 lượt |
| Phân tích tiến bộ hằng tuần (R4) | 172,0 lượt |
| Nháp báo cáo tuần cho phụ huynh (R4) | 172,0 lượt |
| Nháp đánh giá tháng cho chuyên gia (R4) | 40,0 lượt |
| Nháp IEP do AI hỗ trợ (chu kỳ 3 tháng) (R4) | 13,3 lượt |

### Token và chi phí theo tác vụ (USD/tháng/trung tâm, đã gồm 10% dự phòng retry/eval)

| Tác vụ | Release | Lượt | Token vào/lượt | Token ra/lượt | Haiku 5.5 | Sonnet 5.5 | Opus 5.5 |
|---|---|---|---|---|---|---|---|
| T2 Trích xuất ghi chú giọng nói | R2 | 1.320 | 3.500 | 1.600 | 1,67 | 33,40 | 66,79 |
| T3 Phân loại quan sát của phụ huynh | R3 | 160 | 1.200 | 400 | 0,06 | 1,13 | 2,25 |
| T4 Phân tích tiến bộ hằng tuần | R4 | 172 | 8.000 | 2.500 | 0,39 | 7,76 | 15,51 |
| T5 Nháp báo cáo tuần cho phụ huynh | R4 | 172 | 6.000 | 2.000 | 0,30 | 6,05 | 12,11 |
| T6 Nháp đánh giá tháng cho chuyên gia | R4 | 40 | 12.000 | 3.500 | 0,13 | 2,60 | 5,19 |
| T7 Nháp IEP do AI hỗ trợ (chu kỳ 3 tháng) | R4 | 13 | 25.000 | 8.000 | 0,10 | 1,91 | 3,81 |

### Chi phí STT (USD và đồng/tháng/trung tâm)

| Kịch bản giá (chưa kiểm chứng) | USD/phút | USD/tháng | đồng/tháng | đồng/trẻ/tháng |
|---|---|---|---|---|
| Thấp | 0,003 | 3,96 | 102.960 | 2.574 |
| Trung bình | 0,006 | 7,92 | 205.920 | 5.148 |
| Cao | 0,016 | 21,12 | 549.120 | 13.728 |

### Tổng chi phí AI theo tổ hợp model (STT kịch bản Trung bình)

| Tổ hợp | Giai đoạn | LLM USD | STT USD | Tổng đồng/trung tâm | Đồng/trẻ | % doanh thu (59k–79k/trẻ) |
|---|---|---|---|---|---|---|
| A · Tiết kiệm (toàn bộ Haiku 5.5) | R2–R3 | 1,73 | 7,92 | 250.799 | 6.270 | 7,9%–10,6% |
| A · Tiết kiệm (toàn bộ Haiku 5.5) | R4 đầy đủ | 2,64 | 7,92 | 274.608 | 6.865 | 8,7%–11,6% |
| B · Đề xuất khởi điểm (Sonnet 5.5 chỉ cho nháp IEP) | R2–R3 | 1,73 | 7,92 | 250.799 | 6.270 | 7,9%–10,6% |
| B · Đề xuất khởi điểm (Sonnet 5.5 chỉ cho nháp IEP) | R4 đầy đủ | 4,45 | 7,92 | 321.702 | 8.043 | 10,2%–13,6% |
| B+ · Nâng cấp nếu eval yêu cầu (Sonnet 5.5 cho T4, T6, T7) | R2–R3 | 1,73 | 7,92 | 250.799 | 6.270 | 7,9%–10,6% |
| B+ · Nâng cấp nếu eval yêu cầu (Sonnet 5.5 cho T4, T6, T7) | R4 đầy đủ | 14,29 | 7,92 | 577.426 | 14.436 | 18,3%–24,5% |
| C · Chất lượng cao | R2–R3 | 34,52 | 7,92 | 1.103.502 | 27.588 | 34,9%–46,8% |
| C · Chất lượng cao | R4 đầy đủ | 65,10 | 7,92 | 1.898.430 | 47.461 | 60,1%–80,4% |

> Ở Release 1 chi phí AI = 0 (không dùng AI). Báo cáo tuần ở R1–R3 được tổng hợp theo quy tắc,
> nên T5 chỉ phát sinh từ R4.

## 3. Nhận xét

1. **STT là khoản lớn nhất** khi dùng model rẻ (~82% tổng ở R2–R3; 64–75% ở R4 với tổ hợp A, B). Ở mức giá STT "Cao", chỉ riêng
   STT đã ~13.700 đ/trẻ. → Ưu tiên kiểm chứng giá và chất lượng STT trước mọi thứ khác.
2. **LLM trích xuất với Haiku 5.5 rất rẻ** (~1,7 USD/trung tâm/tháng). Dùng Sonnet 5.5 cho trích xuất làm
   chi phí tăng ~20 lần → chỉ đổi khi eval chứng minh Haiku không đạt chất lượng.
3. **Phân tích tiến bộ (T4) nên chủ yếu là tính toán theo quy tắc** (xu hướng, tỷ lệ, mức hỗ trợ) — rẻ
   và kiểm chứng được; LLM chỉ dùng để diễn giải. Đây là lý do tổ hợp B chỉ dùng Sonnet cho nháp IEP.
4. **Tổ hợp B (đề xuất khởi điểm):** ~6.300 đ/trẻ ở R2–R3 và ~8.000 đ/trẻ ở R4 với STT giá trung bình
   (≈ 8–14% giá bán). Mục tiêu ≤ 10% (D-20) **chỉ đạt được nếu giá STT thực tế ở mức thấp–trung bình**
   hoặc giảm thời lượng âm thanh gửi đi (cắt khoảng lặng).
5. Tổ hợp C không khả thi về kinh tế ở mức giá hiện tại.

## 4. Cơ chế kiểm soát (thiết kế trong 006/013)

- **Quota theo trung tâm**: hạn mức phút STT và chi phí LLM mỗi tháng; cảnh báo ở 80%; tới 100% → chặn
  tác vụ AI không thiết yếu, ghi chú giọng nói chuyển sang hàng đợi hoặc nhập thủ công (chức năng lõi
  không bị gián đoạn).
- **Đo theo tác vụ**: mỗi lần gọi ghi provider, model, loại tác vụ, token/phút, chi phí ước tính, trung tâm.
- **Cấu hình model theo tác vụ**: đổi model/provider bằng cấu hình, không sửa nghiệp vụ (no vendor lock-in).
- **Ngưỡng chất lượng trước chi phí**: không hạ model nếu eval tụt dưới ngưỡng đã duyệt.

## 5. Kế hoạch kiểm chứng (bắt buộc trước khi chốt kiến trúc AI ở 006)

> **Cập nhật 2026-12-02:** D-26 đã duyệt E1, E2 với trần 800.000 đ, chỉ dữ liệu giả lập. Kế hoạch chi tiết, 7 tiêu chí benchmark và các điểm dừng cần founder xác nhận (API key, thanh toán): `docs/business/ai-evaluation-plan.md`. Mục tiêu dưới 10% doanh thu là mục tiêu tối ưu dài hạn (D-20), không đánh đổi độ chính xác hay bảo mật.

| Mã | Thực nghiệm | Dữ liệu | Đo | Chi phí dự kiến |
|---|---|---|---|---|
| E1 | So sánh STT: ≥ 1 nhà cung cấp Việt Nam + ≥ 1 nhà cung cấp quốc tế | ≥ 60 đoạn ghi âm **giả lập** (kịch bản ghi chú buổi học, nhiều giọng vùng miền, có tiếng ồn lớp học), do người lớn đọc, không có dữ liệu trẻ thật | Tỷ lệ lỗi từ (WER), lỗi số liệu, độ trễ, giá thực tế/phút, điều khoản dữ liệu | < 500.000 đ |
| E2 | Trích xuất LLM: Haiku 5.5 vs Sonnet 5.5 (và model khác nếu cần) | ≥ 100 transcript giả lập + đáp án chuẩn | Độ chính xác từng trường, **tỷ lệ bịa số liệu (mục tiêu 0)**, ghép sai mục tiêu, token vào/ra thực tế | < 300.000 đ |
| E3 | Đo thời lượng ghi chú thực tế | Design partner, sau cổng FR-116 | Phút/ghi chú, ghi chú/buổi | 0 |

Kết quả E1–E2 cập nhật lại §1–§2 và trình founder trước khi chốt provider (D-08). Chi phí thực nghiệm
cần founder duyệt (nằm trong hạng mục "API AI cho sản phẩm" của ngân sách).
