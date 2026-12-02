# Rà soát cuối Hiến chương trước khi chuyển sang Approved

**Ngày:** 2026-12-02 · **Phiên bản rà soát:** 1.1.0 (định hướng đã được founder đồng ý) → bản nháp 1.2.0
**Kết luận:** Chưa nên chuyển sang Approved khi chưa xử lý 3 điểm mâu thuẫn (mục 1). Các điểm "chưa
kiểm chứng được" (mục 2) không chặn việc phê chuẩn, nhưng phải có cách đo trước khi feature liên quan
được triển khai.

## 1. Điểm mâu thuẫn — cần founder quyết định

| # | Mâu thuẫn | Vị trí | Đề xuất xử lý | Trạng thái |
|---|---|---|---|---|
| M-1 ✅ | Hiến chương II cấm dùng "dữ liệu trẻ thật" trong phát triển/test. D-21 (đã duyệt) cho phép trước cổng FR-116 dùng "dữ liệu giả lập **hoặc đã được ẩn danh phù hợp**". Chưa rõ dữ liệu thật đã ẩn danh có được dùng ở môi trường dev/test hay không | Hiến chương II; D-21 | Dữ liệu ẩn danh chỉ được dùng khi: (a) phương pháp ẩn danh được NB-03 chấp thuận bằng văn bản; (b) chỉ ở môi trường staging có kiểm soát ngang production; (c) **không bao giờ** ở máy local hoặc CI. Ghi thành quyết định **D-25** | ✅ Giải quyết bằng D-25 (2026-12-02) |
| M-2 | Thứ tự ưu tiên sản phẩm của founder xếp "Bảo mật và độ tin cậy" ở vị trí 7. Trong khi đó, Hiến chương coi bảo mật và tách biệt tenant là NON-NEGOTIABLE | Phản hồi founder 2026-12-02 §IV; Hiến chương II, VI | Bản nháp 1.2.0 diễn giải: thứ tự ưu tiên chỉ áp dụng khi chọn giữa các phương án **có cùng mức an toàn**. Nguyên tắc I, II, III, VI là điều kiện bắt buộc, không tham gia đánh đổi | ✅ Founder quyết định M-2 (2026-12-02) |
| M-3 | Nguyên tắc X (v1.1.0) ghi "chặn mềm/cứng khi vượt quota" nhưng không nói khi nào chặn mềm, khi nào chặn cứng | Hiến chương X | Bản nháp 1.2.0: tới 100% thì dừng tác vụ AI không thiết yếu, chức năng thủ công vẫn chạy; mức chặn cho từng loại tác vụ do plan của feature AI (006) định nghĩa | ✅ Founder quyết định M-3 (2026-12-02) |

## 2. Điểm chưa thể kiểm chứng ở thời điểm này

| # | Nội dung | Vì sao chưa kiểm chứng được | Cách sẽ kiểm chứng | Khi nào |
|---|---|---|---|---|
| K-1 | "Mức độ bằng chứng" của nội dung chuyên môn (IV) | Chưa có thang phân loại mức bằng chứng | Feature 003 định nghĩa thang, được chuyên gia giáo dục duyệt (không tự quyết chuyên môn) | Plan 003 |
| K-2 | Mục tiêu ghi nhận ≤ 2 phút thủ công, ~60 giây bằng giọng nói (V) | Chưa có baseline thực tế | Đo baseline khi phỏng vấn (NB-01); đo tự động trong pilot | R1, R2 |
| K-3 | "Test viết trước khi triển khai" cho luồng quan trọng (VII) | Khó chứng minh sau khi đã xong | `tasks.md` xếp task test trước task triển khai; PR ghi lại lần chạy test thất bại trước khi viết code | Mỗi feature |
| K-4 | Tuân thủ pháp luật về dữ liệu cá nhân và trẻ em (Ràng buộc pháp lý) | Chưa có ý kiến luật sư | NB-03 + `docs/legal/data-residency-assessment.md` | Trước cổng FR-116 |
| K-5 | "Mục tiêu chi phí AI dưới 10%" (X) | Chưa có giá STT/LLM thực tế | Thực nghiệm E1, E2 (founder duyệt ngân sách ≤ 800.000 đ) | Trước plan 006 |
| K-6 | Tách biệt tenant cho kênh AI, RAG/vector, thông báo (VI) | Các kênh này chưa được thiết kế | Plan của 006, 009, 010 phải có mục tách biệt từng kênh; test chéo tenant | Theo feature |
| K-7 | "Không sao chép tài liệu độc quyền" (IV) | Phụ thuộc quy trình biên soạn nội dung | Quy trình kiểm định nội dung (FR-024) ghi nguồn và quyền sử dụng; người kiểm định xác nhận | Feature 003 |

## 3. Điểm đã nhất quán sau rà soát

- 13 nguyên tắc không mâu thuẫn với Master Requirements v2.0. Các thay đổi release đều có lý do trong backlog.
- 8 nguyên tắc founder bổ sung ngày 2026-12-01 và các yêu cầu bảo mật ngày 2026-12-02 đã được phản ánh trong bản nháp 1.2.0.
- Quy trình Spec-Kit, Definition of Done và cổng phê duyệt của founder nhất quán với `CLAUDE.md`.

## 4. Đề xuất

1. Founder quyết định M-1 (D-25) và xác nhận cách diễn giải M-2, M-3.
2. Phê chuẩn Hiến chương **v1.2.0**, ghi ngày phê chuẩn.
3. Các điểm K-1 → K-7 được theo dõi trong plan của từng feature tương ứng.

## 5. Phần thay đổi trình phê chuẩn chính thức (v1.1.0 → v1.2.0)

Chỉ liệt kê nội dung **thay đổi**. Phần không đổi giữ nguyên như v1.1.0.

| # | Vị trí | Thay đổi |
|---|---|---|
| 1 | VI. Tách biệt tenant | Liệt kê 11 kênh bắt buộc tách biệt. RLS là lớp bắt buộc nhưng không duy nhất. Role ứng dụng không BYPASSRLS, không sở hữu bảng. Bảng tenant bật FORCE RLS. Tác vụ nền có ngữ cảnh tường minh, không mặc định dùng role đặc quyền. Ngữ cảnh thiếu/sai/giả mạo phải bị từ chối và có test (D-15) |
| 2 | II. Bảo mật & quyền riêng tư (**M-1**) | Thêm phân loại 4 loại dữ liệu (giả lập / ẩn danh / bí danh hóa / cá nhân). Thay tên bằng ID không phải ẩn danh. Trước cổng pháp lý chỉ dùng dữ liệu giả lập hoặc dữ liệu được NB-03 xác nhận ẩn danh. Không dùng giọng nói/hình ảnh thật của trẻ (D-25) |
| 3 | X. Tối ưu chi phí (**M-3**) | Hết quota thì chỉ giới hạn tác vụ AI phát sinh chi phí. 6 chức năng không phụ thuộc AI phải tiếp tục bình thường: hồ sơ, nhật ký thủ công, IEP, tiến bộ, báo cáo đã công bố, xuất dữ liệu. Mục tiêu dưới 10% doanh thu là mục tiêu dài hạn, không đánh đổi độ chính xác hay bảo mật (D-20). Mỗi loại tác vụ AI chọn provider/model riêng dựa trên benchmark (D-08) |
| 4 | Mục mới "Định hướng và thứ tự ưu tiên sản phẩm" (**M-2**) | Sản phẩm thương mại đầy đủ, triển khai theo feature/release; không cắt chức năng dài hạn. An toàn trẻ, bảo mật, quyền riêng tư là điều kiện bắt buộc, không đánh đổi. Thứ tự ưu tiên 8 mục chỉ áp dụng giữa các phương án đã đạt điều kiện. Kiểm chứng với 7 chi nhánh và trung tâm độc lập (D-28) |

**Đề nghị:** founder phê chuẩn v1.2.0. Sau khi phê chuẩn, tôi ghi ngày phê chuẩn và chuyển trạng thái sang Approved.
