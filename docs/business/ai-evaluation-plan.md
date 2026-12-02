# Kế hoạch benchmark AI — Thực nghiệm E1 (STT) và E2 (trích xuất)

**Ngày:** 2026-12-02
**Phê duyệt:** D-26 ✅ — tổng chi phí **≤ 800.000 đ**, **chỉ dữ liệu giả lập**. D-29 ✅ — nghiên cứu cả STT tự host và thương mại; **ưu tiên giọng tổng hợp + kịch bản giả lập**; giọng người lớn tình nguyện chỉ khi có đồng ý phù hợp, mục đích rõ ràng và đã kiểm tra chính sách dữ liệu của provider; **không dùng giọng trẻ**.
**Điều kiện bắt buộc:** trước khi dùng API key hoặc phát sinh thanh toán thực tế, phải báo founder và
chờ founder xác nhận. Tới thời điểm này **chưa gọi bất kỳ API trả phí nào** và chưa đăng ký tài khoản
nhà cung cấp nào.
Liên quan: `docs/architecture/ai-provider-abstraction.md`, `docs/business/ai-cost-model.md`.

## 1. Tiêu chí benchmark (theo yêu cầu founder)

| # | Tiêu chí | Đo thế nào | Áp dụng |
|---|---|---|---|
| 1 | Độ chính xác tiếng Việt | WER/CER trên transcript chuẩn; tách theo vùng miền (Bắc/Trung/Nam) và độ ồn | E1 |
| 2 | Độ chính xác thuật ngữ giáo dục đặc biệt | Tỷ lệ nhận đúng danh sách thuật ngữ (ví dụ "gợi ý lời nói", "làm mẫu", "chơi luân phiên", "giao tiếp mắt"). Danh sách thuật ngữ do chuyên gia duyệt | E1, E2 |
| 3 | Tỷ lệ trích xuất sai | % trường sai so với đáp án chuẩn (mục tiêu, giá trị, mức hỗ trợ, thời lượng) | E2 |
| 4 | Tỷ lệ AI tự tạo dữ liệu | % kết quả có số liệu/mục tiêu **không có** trong đầu vào. **Mục tiêu 0%.** Nếu > 0 ở mức nghiêm trọng thì loại phương án | E2 |
| 5 | Thời gian xử lý | Độ trễ p50/p95 cho ghi chú 1 phút (STT + trích xuất) | E1, E2 |
| 6 | Chi phí | Đơn giá thực tế (từ hóa đơn/usage), quy đổi sang đ/trẻ/tháng bằng `ai_cost_model.py` | E1, E2 |
| 7 | Điều kiện xử lý và lưu trữ dữ liệu | Vị trí xử lý, thời gian lưu, có dùng dữ liệu để huấn luyện hay không, chế độ không lưu dữ liệu, hợp đồng DPA. Ghi nguồn điều khoản và ngày tra cứu | E1, E2 |

Ngưỡng đạt (đề xuất, founder duyệt khi xem kết quả):
- Tiêu chí 4 = 0 lỗi nghiêm trọng.
- Tiêu chí 3 ≤ 5% trường quan trọng.
- Tiêu chí 2 ≥ 90%.
- p95 STT + trích xuất ≤ 20 giây.

## 2. Dữ liệu giả lập

| Bộ | Nội dung | Số lượng | Người tạo | Trạng thái |
|---|---|---|---|---|
| D1 — kịch bản ghi chú | Câu ghi chú buổi học kiểu giáo viên nói (số lần, thời lượng, mức hỗ trợ, nhiều mục tiêu, có câu mơ hồ, có số nói bằng chữ) | ≥ 100 | Founder/AI soạn, **chuyên gia rà soát thuật ngữ** | Mẫu 10 câu: `docs/ai-eval/e2-synthetic-transcripts.sample.jsonl` |
| D2 — đáp án chuẩn | Kết quả trích xuất đúng cho từng kịch bản D1 | ≥ 100 | Như trên | Có trong tệp mẫu |
| D3 — ghi âm | Người lớn tình nguyện đọc kịch bản D1; ≥ 3 vùng miền; có/không tiếng ồn lớp học giả lập | ≥ 60 đoạn | Chi nhánh hỗ trợ | Chưa thu. Giọng người đọc là **dữ liệu cá nhân** (D-25). Theo D-29: chỉ thu khi có đồng ý phù hợp, mục đích rõ ràng; chỉ gửi tới provider đã kiểm tra chính sách dữ liệu. **Ưu tiên D0 (giọng tổng hợp) trước** |
| D0 — giọng tổng hợp | Kịch bản D1 đọc bằng TTS nhiều giọng, có thêm tiếng ồn lớp học giả lập | ≥ 100 đoạn | Tạo tự động | Ưu tiên theo D-29; không có dữ liệu cá nhân. Hạn chế: không đại diện đầy đủ giọng thật nên kết quả STT cần diễn giải thận trọng |

Quy tắc dữ liệu:
- **Không** dùng tên thật, giọng trẻ, hay tình huống của trẻ thật.
- Tên trong kịch bản là tên giả, có đánh dấu.
- Giọng đọc là người lớn đã ký đồng ý cho mục đích benchmark.
- Không dùng giọng tổng hợp (TTS) làm dữ liệu chính, vì không đại diện cho thực tế (chỉ dùng để thử nghiệm sơ bộ).

## 3. Phương án được so sánh

| Mã | Thành phần | Phương án |
|---|---|---|
| E1-a | STT | ≥ 1 nhà cung cấp tại Việt Nam |
| E1-b | STT | ≥ 1 nhà cung cấp quốc tế |
| E1-c | STT | Tự host mã nguồn mở (Whisper/PhoWhisper) trên CPU của VM local/staging (chi phí ~0 cho benchmark) |
| E2-a | Trích xuất | Model chi phí thấp (ứng viên: Claude Haiku 5.5) |
| E2-b | Trích xuất | Model mạnh hơn (ứng viên: Claude Sonnet 5.5), chỉ để so sánh chất lượng |
| E2-c | Trích xuất | ≥ 1 model của nhà cung cấp khác qua cùng contract (tránh khóa nhà cung cấp) |

## 4. Ngân sách (≤ 800.000 đ)

| Hạng mục | Ước tính | Ghi chú |
|---|---|---|
| E1-a, E1-b: ~100 đoạn × ~1 phút × 2 nhà cung cấp × 2 lần chạy | < 200.000 đ | Chạy trước với D0 (giọng tổng hợp). D3 chỉ gửi tới provider đã kiểm tra chính sách dữ liệu (D-29) |
| E1-c | ~0 đ | Chạy trên máy có sẵn |
| E2: 100 kịch bản × 3 model × 2 lần chạy | < 300.000 đ | Ước theo bảng giá model đang lưu |
| Dự phòng | 300.000 đ | Chạy lại, sửa prompt |
| **Trần** | **800.000 đ** | Dừng ngay khi chạm 600.000 đ để báo founder |

## 5. Quy trình và điểm dừng cần founder xác nhận

1. ✅ Soạn bộ D1/D2 mẫu (10 câu) — đã làm, chi phí 0.
2. ⏸️ **Cần founder:** chỉ định chuyên gia rà soát thuật ngữ, mở rộng D1/D2 lên ≥ 100 câu.
3. Tạo D0 (giọng tổng hợp) — chi phí 0 nếu dùng TTS mã nguồn mở chạy local. D3 chỉ thu khi có mẫu đồng ý (D-29).
4. ⏸️ **Cần founder xác nhận trước:** danh sách nhà cung cấp E1-a, E1-b, E2-c; việc tạo tài khoản/API key; phương thức thanh toán. API key được cấp vào môi trường làm việc qua kênh bảo mật (không dán vào chat, không commit).
5. Chạy E1-c (tự host, không tốn phí) song song khi đã có D3.
6. Chạy E1-a/b, E2-a/b/c. Theo dõi chi phí sau mỗi lần chạy.
7. Báo cáo kết quả theo 7 tiêu chí + bảng TCO STT → founder chọn provider cho từng loại tác vụ (cập nhật D-08 và mô hình chi phí).

## 6. Bảo mật khi chạy benchmark

- Chỉ dữ liệu giả lập, đánh dấu rõ.
- API key lưu trong biến môi trường hoặc secret store của môi trường làm việc, không ghi vào repo hay log.
- Kết quả benchmark lưu trong `docs/ai-eval/results/` (không chứa key).
- Ghi lại phiên bản model, ngày chạy và điều khoản dữ liệu đã tra cứu.
