# Feature Specification: Hồ sơ trẻ và kết quả đánh giá

**Feature Branch**: `002-student-profile` *(chỉ là tên thư mục spec; chưa tạo nhánh git — founder cho phép chuẩn bị spec song song, chưa được triển khai)*

**Created**: 2026-12-03

**Status**: Draft — đã cập nhật theo quyết định founder 2026-12-03 (Q1–Q3) và `/speckit-clarify` lần 2 (2026-12-03); **founder xác nhận FQ-1 → FQ-7, UX 002 và hướng thay đổi contract 001 (2026-12-03, lần 3)**; đã có `plan.md` và `tasks.md`; đã chạy `/speckit-analyze` lần 1–3 (xem `analysis-report.md`). **Chưa được `/speckit-implement`.**

**Release**: R1 — Giáo dục cốt lõi (không AI)

**Input**: Yêu cầu của founder (2026-12-03): "Feature 002 — Hồ sơ trẻ và kết quả đánh giá: hồ sơ trẻ; phụ huynh/người giám hộ; xác minh quan hệ giám hộ; phân quyền theo từng trẻ; hồ sơ khám từ cơ sở chuyên môn (lưu kết quả do cơ sở bên ngoài cung cấp — hệ thống không tự chẩn đoán); lịch sử kết quả đánh giá; hồ sơ phát triển cá nhân; điểm mạnh và sở thích; nhu cầu hỗ trợ; giáo viên và chuyên gia phụ trách; lịch sử theo học; chuyển chi nhánh; tài liệu đính kèm; import/export (ưu tiên nhập từ Excel/phần mềm khác — xem trước, ánh xạ cột, báo lỗi từng dòng, chống trùng); dòng thời gian phát triển. Dữ liệu phục vụ được 003, 004, 005, 006, 007, 010. UX đơn giản, mobile-first; kiểm chứng bằng prototype và dữ liệu giả lập với 7 chi nhánh; chưa production. Cân nhắc đồng ý của phụ huynh, quyền tối thiểu, ẩn danh khi xuất, lưu giữ/xóa, audit truy cập hồ sơ trẻ."
Nguồn truy vết: Master Requirements v2.0 — EPIC 02 (MR FR-010 → FR-014), MR FR-002 (chuyển trẻ), MR FR-003 (quyền theo từng trẻ), MR FR-111 (tệp hồ sơ khám), MR FR-112 (phần lõi đồng ý), MR FR-114 (audit); backlog PB-002-01 → PB-002-12; D-27 (xác minh giám hộ), D-21/D-25 (chỉ dữ liệu giả lập trước cổng pháp lý); spec 001 (FR-008, FR-008a, FR-026, FR-031, FR-031a, FR-039).

> **Quy ước mã:** `FR-0xx`, `SC-0xx`, `TC-0xx` trong tài liệu này là mã **cục bộ của spec 002**. Mã của
> Master Requirements ghi là `MR FR-0xx`; mã của spec 001 ghi là `001/FR-0xx`.

## Mục tiêu

1. Mỗi trẻ có **một hồ sơ duy nhất** trong tổ chức, lấy trẻ làm trung tâm (năng lực, điểm mạnh, sở thích, nhu cầu hỗ trợ — không chỉ chẩn đoán), là nguồn dữ liệu gốc cho IEP (004), buổi học (005), giọng nói (006), tiến bộ (007), đề xuất chuyên môn (010).
2. **Quyền theo từng trẻ** thực sự hoạt động: giáo viên/chuyên gia chỉ thấy trẻ được phân công; phụ huynh chỉ thấy con mình sau khi quan hệ giám hộ **đã được xác minh** (D-27); mỗi phần hồ sơ có mức nhạy cảm và quyền riêng.
3. Kết quả khám/đánh giá do **cơ sở bên ngoài** cung cấp được lưu **nguyên văn**, có xác minh và lịch sử; **hệ thống không chẩn đoán, không suy diễn, không sửa kết quả** (Hiến chương I).
4. Có **bằng chứng đồng ý** của người giám hộ theo từng mục đích trước khi xử lý dữ liệu trẻ thật (MR FR-112 lõi, Hiến chương II).
5. Trung tâm **chuyển dữ liệu từ Excel/phần mềm đang dùng** vào hệ thống mà không phải nhập lại, có xem trước và chống trùng; và **xuất được** dữ liệu của mình (Hiến chương XIII).
6. Kiểm chứng UX với **7 chi nhánh bằng prototype và dữ liệu giả lập**; không có dữ liệu trẻ thật trong bất kỳ môi trường nào trước cổng FR-116.

## Clarifications

### Session 2026-12-03

- Q: Phạm vi đồng ý và quyền dữ liệu trong 002 so với 014 (D-02)? → A: Phương án A có bổ sung. 002 làm đủ 9 điểm: đồng ý theo từng mục đích; phiên bản nội dung đồng ý; người đồng ý, người ghi nhận, thời điểm; ghi nhận rút đồng ý; kiểm tra căn cứ xử lý trước tác vụ cần đồng ý; chặn xử lý AI khi chưa đủ điều kiện; audit trail; tiếp nhận yêu cầu truy cập/chỉnh sửa/xuất/xóa (sổ yêu cầu do nhân viên ghi nhận); runbook thủ công. 014 làm phần nâng cao (vòng đời dữ liệu, lưu giữ, tự phục vụ, xử lý yêu cầu nâng cao). Không dời nghĩa vụ bảo vệ dữ liệu sang 014. Nội dung pháp lý, thời hạn, cơ sở xử lý: chờ xác nhận trước G3 (NB-03); spec không kết luận tuân thủ pháp luật. → FR-015, FR-017, FR-017a, FR-018a, FR-018b.
- Q: Ai được xem nội dung hồ sơ khám (S3)? → A: Phương án A có giới hạn. Chuyên gia được phân công xem đầy đủ theo nhiệm vụ. Chủ TT/QL chi nhánh mặc định chỉ thấy siêu dữ liệu; xem nội dung phải chọn lý do truy cập mỗi lần mở, có audit. Giáo viên mặc định chỉ thấy khuyến nghị, nhu cầu hỗ trợ, lưu ý an toàn, điểm mạnh, sở thích. Hành chính chỉ thông tin hành chính. Phụ huynh chỉ trẻ có quan hệ đã xác minh, trong phạm vi chia sẻ. QT SaaS không có quyền mặc định. Thực thi ở backend và tầng dữ liệu, không chỉ UI. AI dùng dữ liệu tối thiểu; bí danh hóa không gọi là ẩn danh. → FR-033, FR-033a, FR-033b, FR-017a.
- Q: Quy trình và người xác minh quan hệ giám hộ (D-27)? → A: Phương án A có hỗ trợ import hàng loạt. Người xác minh: QL chi nhánh hoặc Chủ TT. Nhập được trẻ, người giám hộ, quan hệ từ Excel; quan hệ nhập mặc định chưa xác minh. Không cấp quyền tự động vì trùng email, số điện thoại hoặc tên. Phương thức "dựa trên hồ sơ nhập học đã kiểm tra" có trong danh mục nhưng khóa cho tới khi quy trình được phê duyệt (kiểm chứng 7 chi nhánh + chuyên gia pháp lý). Chỉ lưu bằng chứng tối thiểu + audit. → FR-027, FR-027a, FR-027b, FR-028.
- Q: Hồ sơ trẻ cần những thành phần nào (bổ sung nghiệp vụ mục III)? → A: 20 thành phần; nguồn dữ liệu phân loại bắt buộc (6 loại, "AI đề xuất" khóa); cho phép "Chưa biết / Chưa đánh giá / Chưa có dữ liệu"; không bắt buộc nhập đủ khi tạo. → FR-038a, FR-039a, FR-040a, FR-040b, FR-042, FR-043, FR-043a.
- Q: Yêu cầu UX, import và kiểm chứng (mục IV, V, VIII)? → A: tạo nhanh với 4 trường bắt buộc, lưu nháp, 7 tab theo quyền, tìm thông tin quan trọng ~10 giây là mục tiêu cần kiểm chứng; import bổ sung kiểm tra tệp độc hại, sửa/hủy lô an toàn; kiểm chứng ≥ 14 người thử không chặn phát triển. → FR-082, FR-082a, FR-083a, FR-056a, FR-063a, SC-006, SC-008.

### Session 2026-12-03 (lần 2)

Các câu trả lời dưới đây là **mặc định đã quyết định** cho vòng clarify này (không hỏi lại người dùng). Các mục FQ-n đã được founder trả lời ngày 2026-12-03 — xem Session lần 3 (nguồn chuẩn khi khác với ghi chú lần 2).

- Q: Giáo viên được phân công thấy những phần nào của hồ sơ? → A: **Founder xác nhận (FQ-1, lần 3).** Giáo viên thấy: khuyến nghị đã được chia sẻ (FR-033c), nhu cầu hỗ trợ, lưu ý an toàn, điểm mạnh, sở thích, **cộng** động lực, cách hỗ trợ hữu ích, hoạt động/phương pháp đã áp dụng, hồ sơ phát triển đa chiều (9 lĩnh vực) và mốc phát triển — vì cần cho việc dạy và để giáo viên ghi quan sát. Giáo viên **không** thấy yếu tố gia đình/môi trường gia đình nhạy cảm; mong muốn gia đình chỉ thấy mục được đánh dấu "chia sẻ với giáo viên". → FR-025a, FR-033, FR-039, FR-044, ma trận quyền.
- Q: Khuyến nghị từ hồ sơ khám hiện cho giáo viên khi nào? → A: Chỉ sau khi **Chuyên gia phụ trách** đánh dấu "chia sẻ với giáo viên" trên hồ sơ **đã xác minh**; được biên tập lại câu chữ cho dễ áp dụng, KHÔNG chép chẩn đoán, kết quả hay mã phân loại; mỗi lần chia sẻ/sửa/thu hồi có audit. → FR-033, FR-033c.
- Q: Ai được ghi là người cho đồng ý? → A: Chỉ người giám hộ có quan hệ **Hiệu lực**, có thẩm quyền đồng ý và **đã xác minh** (phương thức V1). Xác minh quan hệ và ghi nhận đồng ý làm được trong **cùng một buổi tiếp nhận** (một luồng liền mạch). → FR-016, FR-016a.
- Q: Danh sách "người giám hộ được nhận thông tin" cho 008/009 gồm ai? → A: Chỉ quan hệ **đã xác minh**, đang **Hiệu lực**, có cờ "được liên hệ", không "Hạn chế", chưa kết thúc. → FR-013a, Data Contracts.
- Q: Chuyên gia nào xem đầy đủ nội dung S3? → A: **Founder xác nhận có điều kiện (FQ-2, lần 3).** Chỉ **Chuyên gia phụ trách** xem đầy đủ. **Chuyên gia tư vấn** thấy siêu dữ liệu và xem nội dung qua cơ chế "mở có lý do" như Chủ TT/QL chi nhánh. Chuyên gia phạm vi toàn tổ chức không được phân công: không thấy S3. → FR-033, FR-033a, FR-035, ma trận quyền.

Điểm mơ hồ nhỏ tự quyết khi quét lại spec (chi tiết triển khai, ghi để truy vết):

- Yếu tố môi trường có 4 nhóm cố định: **bối cảnh gia đình**, **thói quen sinh hoạt ở nhà** (nhạy cảm gia đình — S2-GĐ); **ngôn ngữ ở nhà**, **yếu tố dễ gây khó chịu/kích hoạt** (S2 — giáo viên cần để giữ an toàn). → FR-025a, FR-039.
- Cờ "chia sẻ với giáo viên" của mong muốn gia đình do Chuyên gia phụ trách hoặc QL chi nhánh/Chủ TT đặt; mặc định tắt. → FR-039.
- Mỗi trẻ có tối đa **một** Chuyên gia phụ trách và **một** Giáo viên chính đang hiệu lực; Giáo viên và Chuyên gia tư vấn không giới hạn số lượng. → FR-021.
- Khuyến nghị đã chia sẻ tự **thu hồi** khi hồ sơ khám gốc bị đính chính, bị thay thế hoặc bị ẩn do rút đồng ý M2; Chuyên gia phụ trách chia sẻ lại nếu còn phù hợp. → FR-033c.
- Mỗi người dùng chỉ có **một** phiên mở có lý do đang hiệu lực; mở trẻ khác thì phiên cũ kết thúc. → FR-033a.
- Việc cần xử lý sau khi rút đồng ý là một mục trong sổ yêu cầu dữ liệu, loại **"Xử lý sau rút đồng ý"**, do hệ thống tạo, có hạn và người xử lý như yêu cầu khác. → FR-018, FR-018a.
- Người xác minh hồ sơ khám: Chuyên gia phụ trách; Chuyên gia tư vấn hoặc Chủ TT qua mở có lý do. → FR-035.
- Mâu thuẫn phát hiện khi quét: FR-056 cho nhập điểm mạnh/sở thích/nhu cầu hỗ trợ (S2), nhưng FR-017 chặn S2 khi chưa có M1 và đồng ý không nhập được từ tệp. **Founder quyết FQ-3 (lần 3, có bổ sung):** cột S2 chỉ được áp vào trẻ **đã có** đồng ý M1 hiệu lực (dòng khớp hồ sơ có sẵn, chế độ "bổ sung trường trống"); với trẻ mới tạo từ lô, cột S2 bị bỏ qua và dòng ở trạng thái "Cảnh báo — cần đồng ý M1, nhập lại cột này sau". → FR-056.
- Rút đồng ý M2 có thể ẩn lưu ý an toàn có nội dung sức khỏe (ví dụ dị ứng) khỏi giáo viên — rủi ro an toàn của trẻ. **Đã được thay bằng quyết định founder FQ-4/6 (Session lần 3):** phân loại 5 nhóm dữ liệu; chỉ lưu ý có cờ `essential_safety` và căn cứ đã xác nhận mới tiếp tục hiển thị. → FR-018, FR-018c.

### Session 2026-12-03 (lần 3 — founder xác nhận FQ)

Nguồn: quyết định founder 2026-12-03 (lần 2), ghi ở `docs/decisions/decisions-for-approval.md` D-33, D-34. Thay mọi mặc
định thận trọng của lần 2. Quy tắc pháp lý cụ thể chờ NB-03 trước G3; cơ chế kỹ thuật làm ngay với dữ liệu giả lập.

- Q (FQ-1): Giáo viên được phân công xem gì? → A: **Đồng ý.** Thông tin cơ bản cần thiết; điểm mạnh; sở thích; động lực; nhu cầu hỗ trợ; lưu ý an toàn; cách hỗ trợ đã được ghi nhận hữu ích; hoạt động đã áp dụng; hồ sơ phát triển phù hợp với nhiệm vụ; khuyến nghị giáo dục đã được chia sẻ. **Không** mặc định xem hồ sơ khám đầy đủ, thông tin gia đình nhạy cảm (S2-GĐ) hoặc thông tin không cần cho việc giáo dục trẻ. → FR-025a, FR-033, ma trận quyền (giữ thiết kế lần 2).
- Q (FQ-2): Chuyên gia tư vấn, Chủ TT, QL chi nhánh xem nội dung S3 thế nào? → A: **Đồng ý có điều kiện.** Chuyên gia phụ trách xem đầy đủ theo nhiệm vụ. Người khác chỉ mở khi **đủ cả sáu điều kiện**: (1) đã có quyền truy cập phù hợp (grant của vai trò); (2) mục đích nghiệp vụ hợp lệ (danh mục FR-033a); (3) trẻ thuộc phạm vi được phép (phân công tư vấn / chi nhánh trong phạm vi / toàn tổ chức); (4) lý do được ghi nhận; (5) thời hạn 30 phút; (6) audit. **Nhập lý do không tạo quyền**: người không có grant phù hợp với trẻ đó nhập lý do vẫn bị từ chối, ở API và ở tầng dữ liệu. → FR-033, FR-033a, FR-033b, TC-29, SC-014.
- Q (FQ-7): Giáo viên thấy khuyến nghị từ hồ sơ khám khi nào? → A: **Đồng ý.** Chỉ sau khi Chuyên gia phụ trách **xác nhận và chia sẻ**; chuyên gia biên tập thành hướng dẫn giáo dục dễ hiểu, không làm sai lệch nội dung chuyên môn. Bản chia sẻ **PHẢI lưu liên kết tới bản ghi nguồn và phiên bản gốc** (id, số phiên bản, mã băm khuyến nghị gốc). → FR-033c.
- Q (FQ-4/6): Rút đồng ý thì dữ liệu đã có xử lý thế nào, gồm lưu ý an toàn khi rút M1 hoặc M2? → A: Không mặc định tiếp tục xử lý toàn bộ dữ liệu sau khi rút. Phân **5 nhóm** (FR-018c): (1) an toàn thiết yếu; (2) hồ sơ khám; (3) giáo dục; (4) phục vụ AI; (5) lịch sử cần lưu theo nghĩa vụ. Lưu ý an toàn thiết yếu (cờ `essential_safety`, **không** mặc định cho dữ liệu giáo dục) chỉ tiếp tục hiển thị khi có căn cứ xử lý đã được xác nhận, chỉ thông tin tối thiểu, gắn "Cần rà soát", ghi người chịu trách nhiệm xem xét, không tự động xóa. Consent gate được kiểm tra lại **khi job chạy** (không chỉ lúc tạo job); job đang chờ/đang chạy dừng tại điểm kiểm tra khi đồng ý bị rút. **Giải quyết I2 (HIGH):** cùng một quy tắc cho M1 và M2 — ngoại lệ chỉ cho mục `essential_safety` đã xác nhận căn cứ; mọi lưu ý an toàn khác ẩn như dữ liệu cùng nhóm. Thay mặc định FQ-4 lần 2. → FR-017b, FR-018, FR-018c.
- Q (FQ-3): Nhập cột S2 khi trẻ chưa có M1? → A: Chỉ nhập S2 khi có căn cứ xử lý (M1 hiệu lực **tại lúc áp dụng**). Không âm thầm bỏ dữ liệu: xem trước hiển thị rõ dòng và trường bị từ chối, kèm lý do; báo cáo kết quả lô có số trường bị từ chối; nhập lại được sau khi đủ điều kiện, không tạo trùng khi chạy lại. Giá trị bị từ chối **không** lưu trong staging, log hay báo cáo lỗi (chỉ vị trí dòng/cột + mã lý do). → FR-056, FR-058, FR-060.
- Q (FQ-5): Quét mã độc ClamAV với chi phí nào? → A: Tối ưu chi phí trước: hàng đợi quét, giới hạn số job đồng thời, tệp mới nằm vùng cách ly; trạng thái `pending/clean/infected/failed`, chỉ `clean` được đọc, tải, nhập; lỗi/timeout → giữ "chưa xác nhận an toàn"; không bỏ qua bước quét. Đo RAM, CPU, thời gian quét, ảnh hưởng đến ứng dụng. Chỉ đề xuất nâng RAM VM khi benchmark chứng minh cần; không phát sinh chi phí trước khi founder duyệt. → FR-051a, research R2-09.
- Q: Trải nghiệm người dùng 002? → A: Ưu tiên trải nghiệm hơn CRUD. Bổ sung phần spec còn thiếu: tổng quan giáo viên một màn hình đủ 6 nội dung (FR-083); góc nhìn chuyên gia phục vụ xây IEP ở 004 (FR-083b); màn hình quản lý (FR-009a); không xếp hạng trẻ/giáo viên, không nhập lại thông tin đã có, không thuật ngữ kỹ thuật trên giao diện (FR-081a); ảnh chụp giao diện thực tế sau mỗi nhóm chức năng (DoD 10). Phụ huynh: chỉ data contract và phân quyền cho 009; trang "Con của tôi" (FR-029) là trang tối thiểu xác nhận liên kết, **không** phải cổng phụ huynh. Mobile-first, tối thiểu trường bắt buộc, lưu nháp, bổ sung từng bước đã có (FR-081, FR-082, FR-082a).
- Q: Thay đổi contract 001? → A: Đồng ý định hướng 7 thay đổi (bảng ở plan.md). Bổ sung tương thích ngược đúng phạm vi → triển khai không cần hỏi lại; breaking change hoặc đổi chính sách bảo mật đã duyệt → trình founder.

### Session 2026-12-08 (founder — sau báo cáo tổng kết 002)

Nguồn: `docs/decisions/decisions-for-approval.md` D-37 → D-41. Thay các quy tắc cũ khi khác.

- Q: E2E toàn hệ thống trên CI? → A: **Đồng ý (D-37).** TC-19 chạy với frontend, backend, PostgreSQL, worker thật, dữ liệu giả lập, đủ 7 bước qua giao diện; chỉ cho PR; cache, tái dùng build, hủy lần chạy cũ; không phát sinh chi phí. → TC-19, plan "CI".
- Q: Mã chi nhánh? → A: **Đồng ý (D-38).** → FR-078a.
- Q: Kiểm tra quyền khi tải export? → A: **Kiểm tra ở cả 4 bước (D-39)**; trẻ đã nghỉ theo quy tắc riêng. → FR-065a, FR-007a.
- Q: Quy tắc gộp cho trường một giá trị? → A: **Không** để hồ sơ giữ lại luôn thắng; có màn hình xem trước và người có quyền chọn khi mâu thuẫn (D-40). → FR-006, FR-006a.
- Q: Thêm người giám hộ sau khi tạo hồ sơ? → A: **Bắt buộc trong 002 (D-41).** → FR-011a.
- Kỹ thuật (founder mục II, không đổi phạm vi): nguồn thời gian thống nhất theo luồng (FR-086a), audit xóa/tách (FR-074), giới hạn 48 giờ hoàn tác kiểm ở lớp nghiệp vụ (FR-063b), nháp offline (FR-073).

> **Quy ước FR mới (2026-12-03):** thêm bằng hậu tố chữ cái sau FR liên quan (ví dụ FR-017a) để giữ ổn định
> đánh số FR-001 → FR-086.

## User Scenarios & Testing *(mandatory)*

Bối cảnh kiểm thử chung: tổ chức giả lập "Trung tâm Mẫu (GIẢ LẬP)" có 7 chi nhánh (CN1–CN7), dùng bộ dữ liệu
giả lập của FR-070. Mọi tên trẻ, người giám hộ, cơ sở khám trong ví dụ là **giả lập**.

### User Story 1 — Tạo và quản lý hồ sơ cơ bản của trẻ, người giám hộ và lịch sử theo học (Priority: P1)

Quản lý chi nhánh (hoặc nhân viên hành chính được giao việc tiếp nhận) tạo hồ sơ cho một trẻ mới ngay trên
điện thoại hoặc máy tính: họ tên, ngày sinh, chi nhánh, ngày bắt đầu theo học, một hoặc nhiều người giám hộ
(liên hệ, quan hệ với trẻ). Hệ thống cấp mã học sinh, phát hiện hồ sơ có thể trùng, và ghi lịch sử theo học
(đang tiếp nhận → đang học → tạm nghỉ → đã nghỉ).

**Why this priority**: Không có hồ sơ trẻ thì không feature R1 nào (004, 005, 007, 008) hoạt động. Đây là lát cắt nhỏ nhất có giá trị.

**Independent Test**: Với tài khoản Quản lý CN1 giả lập, tạo 1 trẻ có 2 người giám hộ, chuyển trạng thái sang "Đang học", rồi "Tạm nghỉ"; kiểm tra mã học sinh, cảnh báo trùng, lịch sử theo học và nhật ký kiểm toán.

**Acceptance Scenarios**:

1. **Given** Quản lý CN1 đang đăng nhập, **When** tạo trẻ "Nguyễn Văn Giả (GIẢ LẬP)" với ngày sinh, chi nhánh CN1 và một người giám hộ, **Then** hồ sơ được tạo với mã học sinh duy nhất trong tổ chức, trạng thái "Đang tiếp nhận", và một mục lịch sử theo học bắt đầu tại CN1.
2. **Given** đã có trẻ cùng họ tên (bỏ qua dấu, hoa thường, khoảng trắng) và cùng ngày sinh, **When** tạo trẻ mới trùng các thông tin đó, **Then** hệ thống hiển thị hồ sơ có thể trùng (chỉ các thông tin tối thiểu mà người dùng có quyền xem) và yêu cầu xác nhận "Đây là trẻ khác" trước khi lưu.
3. **Given** một người giám hộ đã tồn tại (anh/chị của trẻ đang học), **When** thêm người giám hộ cho trẻ mới với cùng số điện thoại, **Then** hệ thống gợi ý dùng lại người giám hộ đó thay vì tạo bản ghi trùng.
4. **Given** nhân viên hành chính CN1, **When** mở hồ sơ trẻ, **Then** chỉ thấy phần định danh, liên hệ người giám hộ và lịch sử theo học; không thấy hồ sơ phát triển, hồ sơ khám, tài liệu chuyên môn.
5. **Given** Quản lý CN2, **When** tìm trẻ của CN1 theo tên hoặc mở bằng định danh, **Then** nhận "không tìm thấy" (không phân biệt với trẻ không tồn tại) và sự kiện bị ghi nhật ký.
6. **Given** hồ sơ đang mở trên điện thoại mất mạng giữa chừng, **When** người dùng nhập tiếp, **Then** bản nháp được giữ trên thiết bị (không chứa tệp đính kèm) và gửi khi có mạng; người dùng thấy trạng thái "Đã lưu trên máy / Đã đồng bộ".

---

### User Story 2 — Phân công giáo viên, chuyên gia và quyền theo từng trẻ (Priority: P1)

Quản lý chi nhánh phân công giáo viên phụ trách và chuyên gia phụ trách cho từng trẻ (có ngày bắt đầu/kết thúc,
vai trò trong chăm sóc). Phân công chính là nguồn quyền: giáo viên chỉ thấy trẻ mình phụ trách, và chỉ thấy các
phần hồ sơ cần cho việc dạy. Trên điện thoại, giáo viên mở "Thẻ trẻ" thấy ngay lưu ý an toàn, điểm mạnh, sở thích,
nhu cầu hỗ trợ và người phụ trách.

**Why this priority**: Đây là cơ chế quyền theo trẻ mà 001 để chờ (001/FR-008). Thiếu nó, không thể cho giáo viên dùng hệ thống mà vẫn tuân thủ quyền tối thiểu.

**Independent Test**: Phân công Giáo viên A cho trẻ X (không cho trẻ Y); đăng nhập Giáo viên A: danh sách chỉ có X; truy cập Y bị từ chối; kết thúc phân công → mất quyền ở thao tác kế tiếp.

**Acceptance Scenarios**:

1. **Given** Giáo viên A được phân công trẻ X ở CN1, **When** mở "Học sinh", **Then** chỉ thấy trẻ X; thẻ trẻ hiển thị ảnh/chữ viết tắt, tên, tuổi, lưu ý an toàn, điểm mạnh, sở thích, nhu cầu hỗ trợ, người phụ trách trong ≤ 2 lần chạm từ danh sách.
2. **Given** Giáo viên A, **When** truy cập trẻ Y (cùng chi nhánh, không được phân công), **Then** nhận "không tìm thấy" và sự kiện bị ghi nhật ký.
3. **Given** quản lý kết thúc phân công của Giáo viên A với trẻ X, **When** Giáo viên A thực hiện thao tác kế tiếp trên trẻ X (kể cả trên thiết bị khác), **Then** bị từ chối; dữ liệu trẻ X đã lưu tạm trên thiết bị của A bị xóa ở lần đồng bộ kế tiếp.
4. **Given** một chuyên gia có vai trò ở CN1 và CN2, **When** được phân công trẻ ở cả hai chi nhánh, **Then** thấy đủ các trẻ đó; ở danh sách chi nhánh được cấp chỉ thấy thông tin tối thiểu (tên, mã, tuổi, trạng thái, người phụ trách) của trẻ không được phân công, không mở được nội dung hồ sơ.
5. **Given** quản lý chọn một người không có vai trò Giáo viên/Chuyên gia ở chi nhánh của trẻ, **When** phân công, **Then** bị từ chối với hướng dẫn gán vai trò trước (không leo thang quyền, 001/FR-010).
6. **Given** Chủ trung tâm, **When** xem trẻ X, **Then** thấy lịch sử phân công đầy đủ (ai, vai trò, từ ngày–đến ngày, người phân công).

---

### User Story 3 — Ghi nhận sự đồng ý của người giám hộ theo mục đích (Priority: P1)

Khi tiếp nhận trẻ, nhân viên ghi nhận sự đồng ý của người giám hộ theo từng mục đích xử lý (quản lý hồ sơ giáo
dục, lưu hồ sơ khám/sức khỏe, ảnh của trẻ, chia sẻ qua cổng phụ huynh, xử lý bằng AI…), kèm phiên bản văn bản
đồng ý, hình thức, người ghi nhận và bản chụp giấy đồng ý (nếu có). Hệ thống chặn các xử lý chưa có đồng ý tương ứng.

**Why this priority**: Hiến chương II và cổng FR-116 yêu cầu hệ thống ghi nhận đồng ý hoạt động **trước** dữ liệu thật. Không có phần này thì R1 không thể qua cổng pháp lý.

**Independent Test**: Tạo trẻ chưa có đồng ý → thử tải lên hồ sơ khám và ảnh đại diện → bị chặn có hướng dẫn; ghi nhận đồng ý mục đích "hồ sơ khám" → tải lên được; ghi nhận rút đồng ý → chặn lại và đánh dấu dữ liệu liên quan.

**Acceptance Scenarios**:

1. **Given** trẻ chưa có đồng ý mục đích "Quản lý hồ sơ giáo dục", **When** chuyên gia mở hồ sơ phát triển để nhập, **Then** hệ thống chặn và hiển thị "Cần ghi nhận đồng ý của người giám hộ" kèm nút ghi nhận (với người có quyền).
2. **Given** người giám hộ có thẩm quyền đồng ý, **When** nhân viên ghi nhận đồng ý (chọn mục đích, phiên bản văn bản, hình thức "giấy ký tay", đính kèm bản chụp), **Then** bản ghi đồng ý có hiệu lực, hiển thị trên hồ sơ trẻ dưới dạng huy hiệu theo mục đích, và được ghi nhật ký.
3. **Given** chưa có đồng ý mục đích "Ảnh của trẻ", **When** tải ảnh đại diện, **Then** bị chặn; thẻ trẻ dùng chữ viết tắt thay ảnh.
4. **Given** người giám hộ rút đồng ý mục đích "Lưu hồ sơ khám", **When** nhân viên ghi nhận việc rút, **Then** không ai thêm được hồ sơ khám mới; hồ sơ khám hiện có bị ẩn với mọi người trừ Chủ TT và người được giao xử lý (FR-018), được đánh dấu "chờ xử lý theo yêu cầu rút đồng ý" và đưa vào danh sách việc cần xử lý theo quy trình thủ công (runbook) cho tới khi 014 có chức năng tự phục vụ.
5. **Given** văn bản đồng ý có phiên bản mới, **When** xem danh sách trẻ, **Then** quản lý thấy trẻ nào đang có đồng ý theo phiên bản cũ (để xin lại nếu NB-03 yêu cầu); đồng ý cũ vẫn hiệu lực cho tới khi có quyết định khác.

---

### User Story 4 — Hồ sơ khám và lịch sử kết quả đánh giá từ cơ sở chuyên môn bên ngoài (Priority: P1)

Chuyên gia (hoặc quản lý nhận hồ sơ từ phụ huynh) tạo bản ghi kết quả khám/đánh giá do cơ sở bên ngoài cung cấp:
cơ sở, ngày khám, loại hồ sơ, kết quả **chép nguyên văn** theo tài liệu, khuyến nghị chuyên môn, tệp đính kèm.
Chuyên gia phụ trách đối chiếu với bản gốc và xác minh. Lần khám/đánh giá mới tạo bản ghi mới; lịch sử được giữ đủ.
Hệ thống không bao giờ tự đưa ra hay thay đổi chẩn đoán.

**Why this priority**: MR FR-011 là Must cho R1; 004 cần biết khuyến nghị chuyên môn đã xác minh để lập đánh giá đầu vào.

**Independent Test**: Thêm 2 hồ sơ khám (2023, 2025) cho một trẻ giả lập, xác minh một hồ sơ, thử sửa hồ sơ đã xác minh, xem lịch sử và nhật ký truy cập.

**Acceptance Scenarios**:

1. **Given** trẻ có đồng ý mục đích "Lưu hồ sơ khám", **When** chuyên gia tạo hồ sơ khám (cơ sở "Phòng khám Mẫu (GIẢ LẬP)", ngày khám, loại "Đánh giá phát triển", kết quả nguyên văn, khuyến nghị, tệp PDF), **Then** hồ sơ được lưu ở trạng thái "Chưa xác minh", hiển thị rõ nguồn là "Cơ sở bên ngoài", không phải kết luận của trung tâm hay của hệ thống.
2. **Given** hồ sơ "Chưa xác minh", **When** chuyên gia phụ trách xác nhận đã đối chiếu bản gốc (ghi loại bản gốc đã xem, ghi chú), **Then** trạng thái chuyển "Đã xác minh", lưu người xác minh và thời điểm; người tạo hồ sơ không được tự xác minh hồ sơ do chính mình tạo nếu tổ chức bật "xác minh bởi người thứ hai" (mặc định bật).
3. **Given** hồ sơ đã xác minh, **When** ai đó cố sửa kết quả hay khuyến nghị, **Then** không có thao tác sửa trực tiếp; chỉ có "Tạo bản đính chính" (lưu lý do, giữ bản cũ) hoặc "Thêm hồ sơ mới thay thế".
4. **Given** trẻ có 2 hồ sơ đã xác minh, **When** xem phần "Kết quả khám/đánh giá", **Then** thấy lịch sử theo thời gian; phần tóm tắt trên hồ sơ chỉ lấy từ hồ sơ đã xác minh gần nhất và luôn ghi "Theo [cơ sở], ngày [dd/mm/yyyy]".
5. **Given** giáo viên được phân công, **When** mở thẻ trẻ hoặc tab "Hồ sơ khám", **Then** chỉ thấy **khuyến nghị đã được Chuyên gia phụ trách chia sẻ** từ hồ sơ đã xác minh (kèm "Theo [cơ sở], ngày [dd/mm/yyyy]"); không thấy kết quả, mã phân loại, tệp đính kèm y tế, và không thấy khuyến nghị chưa được chia sẻ (FR-033, FR-033c).
6. **Given** Chuyên gia tư vấn được phân công trẻ X, **When** mở tab "Hồ sơ khám", **Then** chỉ thấy siêu dữ liệu; muốn xem nội dung phải "mở có lý do" như Chủ TT/QL (FR-033a).
7. **Given** Chủ TT mở tab "Hồ sơ khám" của trẻ X, **When** chưa chọn lý do truy cập, **Then** chỉ thấy siêu dữ liệu (loại, cơ sở, ngày khám, trạng thái xác minh); khi chọn lý do "Đối chiếu/xác minh hồ sơ" + ghi chú, **Then** thấy nội dung trong phiên tối đa 30 phút và sự kiện được ghi nhật ký kèm lý do (FR-033a).
8. **Given** Quản lý CN1 không có phiên mở có lý do còn hiệu lực, **When** gọi trực tiếp interface hoặc truy vấn dữ liệu nội dung S3 của trẻ CN1, **Then** không nhận được nội dung (0 dòng) ở cả tầng nghiệp vụ và tầng dữ liệu (FR-033b).
9. **Given** người có quyền mở tệp hồ sơ khám, **When** tải/xem tệp, **Then** liên kết có hạn ≤ 5 phút, mỗi lần xem/tải được ghi nhật ký truy cập.

---

### User Story 5 — Hồ sơ phát triển cá nhân, điểm mạnh, sở thích và nhu cầu hỗ trợ (Priority: P2)

Chuyên gia và giáo viên phụ trách cùng xây dựng hồ sơ phát triển theo 13 lĩnh vực của MR FR-012 (mô tả hiện
trạng bằng lời, điểm mạnh, nhu cầu hỗ trợ trong từng lĩnh vực), danh sách điểm mạnh và sở thích (dùng để cá nhân
hóa hoạt động), nhu cầu hỗ trợ và lưu ý an toàn, mong muốn của gia đình. Mỗi lần cập nhật được lưu thành phiên bản,
ghi người cập nhật và **nguồn thông tin** theo danh mục FR-042 (ví dụ giáo viên quan sát / phụ huynh cung cấp / nhận định chuyên gia / đánh giá giáo dục).

**Why this priority**: Là đầu vào chính cho đánh giá đầu vào và IEP (004), nhưng 004 có thể bắt đầu với hồ sơ cơ bản và hồ sơ khám; vì vậy P2.

**Independent Test**: Chuyên gia nhập 3 lĩnh vực, 2 điểm mạnh, 3 sở thích, 1 lưu ý an toàn; giáo viên bổ sung một sở thích; xem lịch sử phiên bản và nhãn nguồn.

**Acceptance Scenarios**:

1. **Given** chuyên gia phụ trách, **When** cập nhật lĩnh vực "Giao tiếp và ngôn ngữ" kèm nguồn "Nhận định chuyên gia", **Then** một phiên bản mới được lưu; phiên bản trước vẫn xem được; mỗi lĩnh vực hiển thị ngày cập nhật gần nhất và nguồn.
2. **Given** giáo viên phụ trách trên điện thoại, **When** thêm sở thích "Thích xếp khối màu" bằng 1 trường nhập và nút chọn nhanh, **Then** sở thích được thêm với nhãn nguồn "Giáo viên quan sát" trong ≤ 30 giây.
3. **Given** lưu ý an toàn "Dị ứng đậu phộng (GIẢ LẬP)", **When** bất kỳ người được phân công nào mở thẻ trẻ, **Then** lưu ý an toàn hiển thị nổi bật ở đầu thẻ.
4. **Given** thông tin do phụ huynh kể lại, **When** nhập, **Then** phải chọn nguồn "Phụ huynh cung cấp"; hệ thống không cho lưu thông tin phát triển mà không có nguồn.
5. **Given** một lĩnh vực chưa có thông tin, **When** xem hồ sơ, **Then** hiển thị "Chưa có thông tin" (không suy đoán, không để trống gây hiểu nhầm).

---

### User Story 6 — Xác minh quan hệ giám hộ và liên kết tài khoản phụ huynh (Priority: P2)

Một phụ huynh đã có tài khoản vai trò Phụ huynh (001) được liên kết với hồ sơ người giám hộ của trẻ. Người có thẩm
quyền (Quản lý chi nhánh hoặc Chủ TT) xác minh quan hệ giám hộ theo phương thức được bật (FR-027), ghi người xác minh, loại bằng chứng đã đối chiếu
(không lưu bản sao giấy tờ tùy thân), thời điểm. Chỉ sau khi xác minh, tài khoản mới có quyền xem đúng trẻ đó.
Quyền bị thu hồi khi thay đổi giám hộ, theo yêu cầu, khi có hạn chế pháp lý, hoặc khi trẻ nghỉ học.

**Why this priority**: D-27 bắt buộc trước khi phụ huynh xem được trẻ. Cổng phụ huynh (009) ở R3 nên chưa chặn R1; nhưng cơ chế phải có trước 009.

**Independent Test**: Tạo tài khoản Phụ huynh P (CN1), liên kết P với người giám hộ của trẻ X ở trạng thái "Chờ xác minh" → P không thấy X; xác minh → P thấy thẻ tối thiểu của X, không thấy trẻ Y; thu hồi → P mất quyền ở thao tác kế tiếp.

**Acceptance Scenarios**:

1. **Given** tài khoản Phụ huynh P được liên kết với người giám hộ của trẻ X ở trạng thái "Chờ xác minh", **When** P đăng nhập, **Then** P thấy thông báo "Đang chờ trung tâm xác minh" và không thấy bất kỳ dữ liệu nào của X.
2. **Given** người có thẩm quyền đã đối chiếu bằng chứng, **When** ghi "Đã xác minh" (loại bằng chứng, ghi chú, thời điểm), **Then** P thấy trang "Con của tôi" tối thiểu của X (tên, chi nhánh, trạng thái theo học, giáo viên/chuyên gia phụ trách); không thấy hồ sơ khám, hồ sơ phát triển hay ghi chú nội bộ (nội dung chia sẻ cho phụ huynh thuộc 009).
3. **Given** người xác minh cũng là phụ huynh của trẻ X, **When** tự xác minh liên kết của chính mình, **Then** bị từ chối.
4. **Given** tòa án hạn chế quyền của một người giám hộ (tình huống giả lập), **When** quản lý đánh dấu quan hệ là "Hạn chế", **Then** liên kết tài khoản bị thu hồi ngay, người đó không nhận được bất kỳ thông tin nào về trẻ, và các nhân viên phụ trách thấy cảnh báo "Không cung cấp thông tin cho người này".
5. **Given** trẻ X chuyển trạng thái "Đã nghỉ", **When** P đăng nhập, **Then** quyền xem X đã bị thu hồi; P vẫn đăng nhập được nếu còn con khác đang học.
6. **Given** mọi lần cấp, xác minh, từ chối, thu hồi, **When** Chủ trung tâm xem nhật ký, **Then** thấy đủ người thực hiện, thời điểm, lý do.
7. **Given** tài khoản Phụ huynh P có email và số điện thoại trùng với người giám hộ của trẻ X (nhập từ Excel), **When** P đăng nhập, **Then** P không thấy X; hệ thống không tự tạo liên kết hay cấp quyền; quan hệ nhập hiển thị "Chưa xác minh" (FR-027a).
8. **Given** Quản lý CN1 xác minh liên kết, **When** chọn phương thức, **Then** chỉ "Gặp trực tiếp, đối chiếu bản gốc" chọn được; "Dựa trên hồ sơ nhập học đã kiểm tra" hiển thị "Chưa được phê duyệt" và không chọn được (FR-027b).

---

### User Story 7 — Nhập dữ liệu từ Excel/CSV hoặc phần mềm đang dùng (Priority: P2)

Quản lý tải lên tệp Excel/CSV (mẫu của hệ thống hoặc tệp xuất từ phần mềm/bảng tính trung tâm đang dùng), ánh xạ
cột (hệ thống tự gợi ý theo tên cột, lưu được mẫu ánh xạ để dùng lại cho 7 chi nhánh), xem trước kết quả với trạng thái
từng dòng (hợp lệ / cảnh báo / lỗi / có thể trùng), chọn cách xử lý dòng trùng, rồi xác nhận nhập. Lỗi được báo theo
từng dòng, có thể tải báo cáo lỗi để sửa và nhập lại.

**Why this priority**: Founder ưu tiên để onboard 7 chi nhánh mà không nhập lại; là P2 cao nhất vì phụ thuộc US1 và chỉ dùng với dữ liệu thật sau cổng FR-116. Trước cổng, kiểm chứng bằng tệp giả lập mô phỏng định dạng thực tế.

**Independent Test**: Nhập tệp giả lập 150 dòng có cài sẵn 10 dòng lỗi, 6 dòng trùng với hồ sơ đã có, 3 cặp trùng trong tệp, tên cột khác mẫu; kiểm tra gợi ý ánh xạ, báo lỗi theo dòng, không tạo trùng, có thể nhập lại tệp đã sửa mà không tạo bản sao.

**Acceptance Scenarios**:

1. **Given** tệp có cột "Họ và tên bé", "NS", "SĐT mẹ", **When** tải lên, **Then** hệ thống gợi ý ánh xạ sang Họ tên trẻ, Ngày sinh, Số điện thoại người giám hộ; người dùng chỉnh được và lưu thành "Mẫu ánh xạ CN3".
2. **Given** dòng 17 có ngày sinh "31/02/2020", **When** xem trước, **Then** dòng 17 ở trạng thái "Lỗi" với lý do "Ngày sinh không hợp lệ" và cột liên quan; các dòng hợp lệ vẫn nhập được.
3. **Given** dòng 42 trùng họ tên + ngày sinh với trẻ đã có, **When** xem trước, **Then** dòng ở trạng thái "Có thể trùng"; người dùng chọn "Bỏ qua" (mặc định), "Bổ sung vào hồ sơ đã có (chỉ điền trường đang trống)" hoặc "Tạo hồ sơ mới (xác nhận là trẻ khác)"; hệ thống không bao giờ tự gộp hoặc ghi đè.
4. **Given** đã nhập xong lô, **When** tải lại đúng tệp đó, **Then** hệ thống nhận ra lô đã nhập và không tạo hồ sơ trùng.
5. **Given** tệp chứa cột chẩn đoán, **When** ánh xạ, **Then** cột đó không thể ánh xạ vào hồ sơ khám (hồ sơ khám phải tạo từng bản có tài liệu và xác minh); người dùng được cảnh báo và cột bị bỏ qua.
6. **Given** tổ chức chưa được bật "dữ liệu thật" (FR-069), **When** tải tệp lên một tổ chức không phải giả lập, **Then** bị từ chối.
7. **Given** tệp `.xlsm` có macro, hoặc tệp `.xlsx` có ô công thức và liên kết ngoài, **When** tải lên, **Then** tệp có macro bị từ chối; với ô công thức, hệ thống chỉ đọc giá trị đã lưu, không thực thi, và đánh dấu "Cảnh báo" ở dòng đó (FR-056a).
8. **Given** lô đang "Chờ xác nhận" có 4 dòng lỗi, **When** người dùng sửa 4 ô trên màn hình xem trước hoặc hủy lô, **Then** dòng đã sửa được kiểm tra lại; hủy lô không tạo dữ liệu nào và tệp nguồn bị xóa (FR-063a).

---

### User Story 8 — Dòng thời gian phát triển (Priority: P2)

Người có quyền mở dòng thời gian của trẻ: các sự kiện theo thời gian (nhập học, chuyển chi nhánh, hồ sơ khám mới/đã
xác minh, cập nhật hồ sơ phát triển, thay đổi người phụ trách, mốc phát triển do giáo viên/chuyên gia ghi), lọc theo loại.
Mỗi sự kiện có nhãn nguồn và chỉ hiển thị với người có quyền xem phần hồ sơ tương ứng. Khung này để các feature sau
(004 IEP, 005 buổi học, 007 tiến bộ, 008 báo cáo, 009 phụ huynh, 010 đề xuất) đăng ký thêm loại sự kiện.

**Why this priority**: MR FR-013 tăng dần qua các feature; 002 chỉ cần khung và sự kiện của mình.

**Independent Test**: Thực hiện chuỗi thao tác trên một trẻ (nhập học, thêm hồ sơ khám, ghi mốc phát triển, chuyển chi nhánh); dòng thời gian hiển thị đúng thứ tự; giáo viên không thấy sự kiện hồ sơ khám nếu không có quyền.

**Acceptance Scenarios**:

1. **Given** trẻ có các sự kiện trên, **When** chuyên gia phụ trách mở dòng thời gian, **Then** thấy toàn bộ theo thứ tự thời gian mới nhất trước, mỗi sự kiện có ngày, loại, tóm tắt, nguồn, người ghi.
2. **Given** giáo viên phụ trách không có quyền xem hồ sơ khám, **When** mở dòng thời gian, **Then** không thấy sự kiện thuộc phần hồ sơ khám (không thấy cả tiêu đề).
3. **Given** giáo viên, **When** ghi mốc "Lần đầu tự đi giày (GIẢ LẬP)" bằng 1 câu + ngày, **Then** mốc xuất hiện với nhãn "Giáo viên quan sát"; sửa mốc sau đó giữ lịch sử.
4. **Given** sự kiện có ngày xảy ra khác ngày ghi (nhập bù), **When** hiển thị, **Then** sắp theo ngày xảy ra và hiển thị cả ngày ghi.

---

### User Story 9 — Truy vết truy cập hồ sơ trẻ (Priority: P2)

Chủ trung tâm và quản lý chi nhánh xem được "Ai đã xem/xuất/sửa hồ sơ của trẻ này" và lọc nhật ký theo trẻ; các
lần truy cập phần nhạy cảm (hồ sơ khám, tài liệu, xuất dữ liệu) luôn được ghi.

**Why this priority**: Hiến chương IX và MR FR-114 bắt buộc; lớp ghi đã có ở 001, 002 bổ sung loại sự kiện và màn xem theo trẻ.

**Independent Test**: Chuyên gia mở hồ sơ khám, tải 1 tệp, quản lý xuất danh sách; Chủ TT mở "Lịch sử truy cập" của trẻ thấy đủ 3 sự kiện; không có nội dung nhạy cảm trong nhật ký.

**Acceptance Scenarios**:

1. **Given** chuyên gia xem hồ sơ khám của trẻ X, **When** Chủ TT mở lịch sử truy cập của X, **Then** thấy sự kiện "Xem hồ sơ khám" với người, thời điểm, kết quả; không thấy nội dung hồ sơ trong nhật ký.
2. **Given** Quản lý CN1, **When** mở lịch sử truy cập, **Then** chỉ thấy sự kiện của trẻ thuộc CN1 (theo chi nhánh tại thời điểm xảy ra sự kiện).
3. **Given** một người dùng bị từ chối khi mở trẻ không được phân công, **When** xem nhật ký, **Then** có sự kiện "bị từ chối" tương ứng.

---

### User Story 10 — Chuyển trẻ giữa các chi nhánh (Priority: P3)

Quản lý chi nhánh nguồn đề nghị chuyển trẻ sang chi nhánh khác; quản lý chi nhánh đích (hoặc Chủ trung tâm) chấp nhận,
chọn người phụ trách mới. Toàn bộ lịch sử đi theo trẻ; nhân sự chi nhánh cũ mất quyền; có lịch sử chuyển và audit.

**Why this priority**: MR FR-002 yêu cầu, nhưng mvp-scope đánh dấu "làm khi có nhu cầu thật" — không chặn pilot.

**Independent Test**: Chuyển trẻ X từ CN1 sang CN3: giáo viên CN1 mất quyền, giáo viên CN3 được phân công thấy toàn bộ lịch sử; lịch sử theo học có 2 đoạn; nhật ký có sự kiện chuyển.

**Acceptance Scenarios**:

1. **Given** Quản lý CN1 đề nghị chuyển X sang CN3 kèm lý do và ngày hiệu lực, **When** Quản lý CN3 chấp nhận và phân công giáo viên mới, **Then** từ ngày hiệu lực, X thuộc CN3; đoạn theo học ở CN1 đóng lại, đoạn ở CN3 mở ra; phân công cũ ở CN1 kết thúc.
2. **Given** Chủ trung tâm, **When** thực hiện chuyển trực tiếp, **Then** không cần bước chấp nhận; vẫn ghi lý do và audit.
3. **Given** X có tài khoản phụ huynh đã xác minh với vai trò Phụ huynh chỉ ở CN1, **When** chuyển xong, **Then** hệ thống nhắc quản lý CN3 cấp vai trò Phụ huynh ở CN3; quan hệ giám hộ đã xác minh được giữ (không phải xác minh lại), quyền xem trẻ có lại ngay khi vai trò ở CN3 được cấp.
4. **Given** đề nghị chuyển chưa được chấp nhận, **When** quá 14 ngày hoặc người đề nghị hủy, **Then** đề nghị hết hiệu lực; trẻ vẫn ở CN1.
5. **Given** chi nhánh đích đang "ngừng hoạt động", **When** đề nghị chuyển, **Then** bị từ chối.

---

### User Story 11 — Xuất dữ liệu theo quyền, có tùy chọn bí danh hóa (Priority: P3)

Chủ trung tâm (toàn tổ chức) hoặc quản lý chi nhánh (chi nhánh mình) xuất danh sách trẻ, người giám hộ, lịch sử theo
học, phân công, hồ sơ phát triển ra CSV/XLSX; xuất **trọn bộ hồ sơ một trẻ** (dữ liệu có cấu trúc + tệp gốc) để đáp
ứng yêu cầu của người giám hộ hoặc chuyển trường; và xuất **bản bí danh hóa** (loại bỏ định danh trực tiếp) cho mục
đích thống kê nội bộ, được ghi rõ là vẫn là dữ liệu cá nhân (D-25).

**Why this priority**: Hiến chương XIII bắt buộc mỗi feature bổ sung dữ liệu vào chức năng xuất; nhưng không chặn quy trình hằng ngày.

**Independent Test**: Xuất danh sách CN1 (CSV), xuất trọn bộ hồ sơ trẻ X, xuất bản bí danh hóa; kiểm tra quyền, xác thực lại, audit, hạn 24 giờ, không có định danh trực tiếp trong bản bí danh hóa.

**Acceptance Scenarios**:

1. **Given** Quản lý CN1, **When** xuất danh sách trẻ, **Then** phải xác thực lại; tệp chỉ có trẻ CN1 và chỉ các phần quản lý được xem; liên kết tải hết hạn sau 24 giờ; sự kiện được ghi nhật ký.
2. **Given** bản xuất bí danh hóa, **When** mở tệp, **Then** không có họ tên, ngày sinh đầy đủ (chỉ tuổi theo tháng), mã học sinh, thông tin người giám hộ, địa chỉ, số điện thoại, ảnh, và **không có trường văn bản tự do**; mỗi trẻ được thay bằng mã ngẫu nhiên chỉ dùng cho lần xuất đó; tệp có dòng ghi chú "Dữ liệu bí danh hóa — vẫn là dữ liệu cá nhân, không phải ẩn danh".
3. **Given** giáo viên, **When** tìm chức năng xuất, **Then** không có (giáo viên không xuất dữ liệu hàng loạt).
4. **Given** ô dữ liệu bắt đầu bằng `=`, `+`, `-`, `@`, **When** xuất CSV/XLSX, **Then** ô được vô hiệu hóa công thức (001/FR-039).

---

### Edge Cases

- **Trẻ trùng giữa các chi nhánh**: cùng một trẻ từng học ở CN2 và được tạo lại ở CN5 → kiểm tra trùng chạy trên **toàn tổ chức**, nhưng người tạo chỉ thấy thông tin tối thiểu (mã, chi nhánh hiện tại) của hồ sơ trùng ngoài phạm vi; đề xuất "Yêu cầu chuyển chi nhánh" thay vì tạo mới.
- **Gộp hồ sơ trùng đã lỡ tạo**: chỉ Chủ TT hoặc quản lý có quyền với cả hai hồ sơ được gộp; gộp giữ toàn bộ lịch sử, hồ sơ bị gộp chuyển thành "Đã gộp vào [mã]" chỉ đọc, có audit; không gộp tự động.
- **Trẻ không có ngày sinh chính xác** (chỉ biết tháng/năm): cho phép nhập độ chính xác "tháng/năm" và hiển thị tuổi gần đúng; kiểm tra trùng dùng tháng/năm.
- **Tên tiếng Việt khác cách gõ** (Unicode tổ hợp/dựng sẵn, có/không dấu, thừa khoảng trắng): chuẩn hóa trước khi so trùng và tìm kiếm.
- **Trẻ có nhiều người giám hộ với quyền khác nhau** (bố mẹ ly hôn, ông bà nuôi): mỗi quan hệ có cờ riêng "có thẩm quyền đồng ý" và "được liên hệ"; chỉ người có thẩm quyền đồng ý mới được ghi là người cho đồng ý.
- **Người giám hộ bị hạn chế bởi quyết định pháp lý**: quan hệ "Hạn chế" → thu hồi mọi liên kết, không được chọn làm người nhận thông tin, cảnh báo cho nhân viên phụ trách; ghi lý do không chứa chi tiết vụ việc ngoài mức cần thiết.
- **Hai người giám hộ đồng ý/rút đồng ý khác nhau**: áp dụng nguyên tắc thận trọng — một mục đích bị coi là "đã rút" khi bất kỳ người giám hộ có thẩm quyền nào rút, cho tới khi NB-03 kết luận khác (giả định).
- **Trẻ đến tuổi cần lấy ý kiến của chính trẻ** (lớn tuổi): ngoài phạm vi kỹ thuật của 002; ghi chú trong bản ghi đồng ý được phép; điều kiện pháp lý chờ NB-03.
- **Phân công hết hạn trong lúc giáo viên đang nhập offline**: khi đồng bộ, thay đổi bị từ chối với thông báo rõ ràng; bản nháp không được áp vào hồ sơ; quản lý được thông báo để xử lý.
- **Hai người sửa cùng phần hồ sơ đồng thời**: người lưu sau được thông báo có xung đột và xem bản mới nhất; không ghi đè thầm lặng.
- **Hồ sơ khám viết tay khó đọc / tiếng nước ngoài**: cho phép lưu "kết quả nguyên văn" kèm ghi chú "chép lại một phần — xem tài liệu gốc"; không dịch hay diễn giải thành chẩn đoán.
- **Hồ sơ khám mâu thuẫn nhau** giữa hai cơ sở: hệ thống hiển thị cả hai với nguồn và ngày, không chọn hộ "kết quả đúng"; chuyên gia có thể ghi nhận xét chuyên môn (gắn nhãn "Nhận xét của chuyên gia trung tâm"), tách biệt khỏi kết quả của cơ sở.
- **Tệp tải lên nhiễm mã độc, sai định dạng, quá lớn, ảnh chứa vị trí GPS**: bị từ chối hoặc được xử lý lại theo FR-055; người dùng nhận thông báo không chứa nội dung tệp.
- **Import tệp rất lớn hoặc sai mã hóa ký tự** (CSV ANSI/UTF-8, dấu phân cách `;`): tự nhận diện mã hóa phổ biến, cho chọn lại; vượt giới hạn kích thước/dòng → từ chối với hướng dẫn chia tệp.
- **Import cột ngày sinh nhiều định dạng** (`dd/mm/yyyy`, `yyyy-mm-dd`, số ngày Excel): nhận diện; mơ hồ (`03/04/2020`) → theo định dạng người dùng chọn cho cả cột, mặc định `dd/mm/yyyy`.
- **Import bị gián đoạn giữa chừng**: lô có trạng thái; chạy lại không tạo trùng (idempotent); dòng đã nhập được đánh dấu.
- **Phân công giáo viên đã bị vô hiệu hóa tư cách thành viên**: phân công tự kết thúc ở thời điểm vô hiệu hóa (quyền mất theo 001/FR-015); trẻ xuất hiện trong danh sách "Trẻ chưa có giáo viên phụ trách" của quản lý.
- **Trẻ không còn người phụ trách nào**: vẫn truy cập được bởi quản lý; cảnh báo trong Tổng quan.
- **Chi nhánh bị ngừng hoạt động khi còn trẻ đang học**: không chặn ngừng chi nhánh ở 001, nhưng 002 hiển thị cảnh báo danh sách trẻ cần chuyển; trẻ vẫn truy cập được bởi Chủ TT.
- **Người dùng giữ hai vai trò** (Chuyên gia ở CN1, Phụ huynh của một trẻ ở CN1): quyền theo vai trò đang chọn (001/FR-007); khi ở vai trò Phụ huynh chỉ thấy con mình; không tự xác minh con mình.
- **Trẻ nghỉ rồi quay lại**: mở lại hồ sơ cũ (không tạo mới), thêm đoạn theo học mới; phân công và liên kết phụ huynh phải cấp lại.
- **Yêu cầu xóa hồ sơ** của người giám hộ trước khi có 014: không có nút xóa cứng cho người dùng; ghi vào sổ yêu cầu dữ liệu (FR-018a) và xử lý theo runbook, có audit (xem FR-064, FR-018b).
- **Người gửi yêu cầu dữ liệu chưa được xác minh là người giám hộ có thẩm quyền**: yêu cầu vẫn được ghi sổ ở trạng thái "Đang xác minh người yêu cầu"; không cung cấp dữ liệu cho tới khi xác minh xong.
- **Tài liệu đánh giá giáo dục cũ có ghi chẩn đoán**: phần chẩn đoán phải nhập thành hồ sơ khám (S3, FR-031); bản ghi đánh giá giáo dục (FR-038a) không chứa kết luận chẩn đoán; tệp chứa chẩn đoán phải chọn loại tài liệu S3.
- **Người không có grant nhập lý do mở S3** (giáo viên, chuyên gia đã hết phân công, QL chi nhánh khác): bị từ chối như ngoài phạm vi, có audit; tầng dữ liệu không tạo phiên (FR-033a, TC-29).
- **Rút đồng ý khi job đang chờ/đang chạy** (lô nhập đang áp dụng, xử lý ảnh của trẻ): job dừng tại điểm kiểm tra kế tiếp, không ghi thêm dữ liệu thuộc mục đích đó, trạng thái "Dừng do thay đổi đồng ý" (FR-017b, TC-30).
- **Lưu ý an toàn thiết yếu khi rút đồng ý**: không tự xóa; ẩn cho tới khi người chịu trách nhiệm xác nhận căn cứ; nếu xác nhận thì hiện tối thiểu với "Cần rà soát" (FR-018c).
- **Nhập cột S2 cho trẻ chưa có M1**: trường bị từ chối hiện rõ ở xem trước và báo cáo kết quả, giá trị không được lưu; nhập lại sau khi có đồng ý không tạo trùng (FR-056, TC-31).
- **ClamAV lỗi, quá tải hoặc quá thời gian**: tệp giữ "Đang kiểm tra"/"Chưa xác nhận an toàn", không đọc/tải/nhập được, thử lại theo hàng đợi; không bỏ qua quét (FR-051a, TC-32).
- **Hồ sơ khám nguồn có phiên bản mới sau khi khuyến nghị đã chia sẻ**: bản chia sẻ cũ vẫn trỏ đúng phiên bản gốc; đính chính/thay thế làm bản chia sẻ tự thu hồi (FR-033c).
- **Chủ TT/QL mở nội dung S3 nhiều lần trong ngày**: mỗi lần mở mới (sau khi phiên 30 phút hết hạn hoặc chuyển sang trẻ khác) phải chọn lại lý do.

## Requirements *(mandatory)*

### Functional Requirements

#### A. Hồ sơ cơ bản và vòng đời theo học (MR FR-010, PB-002-01)

- **FR-001**: Hệ thống PHẢI cho phép người có quyền (ma trận quyền 002) tạo hồ sơ trẻ với trường bắt buộc tối thiểu: họ tên, ngày sinh (kèm độ chính xác: ngày / tháng-năm), chi nhánh, ngày bắt đầu theo học. Trường tùy chọn: tên thường gọi, giới tính, ngôn ngữ dùng ở nhà, ảnh đại diện (cần đồng ý mục đích "Ảnh của trẻ"), nhóm/lớp (nhãn văn bản cho tới khi 011 có quản lý lớp), ghi chú hành chính.
- **FR-002**: Mỗi trẻ PHẢI có **mã học sinh** duy nhất trong tổ chức, do hệ thống cấp theo định dạng cấu hình được ở tổ chức (mặc định tiền tố + số thứ tự); mã nhập từ hệ thống cũ được giữ nếu không trùng. Mã học sinh là mã nghiệp vụ hiển thị, KHÔNG ĐƯỢC dùng làm định danh trong địa chỉ trang (001/FR-024, FR-032).
- **FR-003**: Hồ sơ trẻ PHẢI có trạng thái theo học: **Đang tiếp nhận**, **Đang học**, **Tạm nghỉ**, **Đã nghỉ**; và trạng thái kỹ thuật **Đã gộp** (chỉ đọc). Mỗi lần đổi trạng thái PHẢI ghi ngày hiệu lực, lý do (chọn nhanh + ghi chú tùy chọn), người thực hiện.
- **FR-004**: Hệ thống PHẢI lưu **lịch sử theo học** gồm các đoạn (chi nhánh, từ ngày, đến ngày, trạng thái, lý do kết thúc). Chuyển chi nhánh, nghỉ, quay lại đều tạo/đóng đoạn; không xóa đoạn cũ.
- **FR-005**: Khi tạo/sửa trẻ, hệ thống PHẢI kiểm tra trùng trên **toàn tổ chức** theo: (a) họ tên đã chuẩn hóa (bỏ dấu, hoa thường, khoảng trắng, chuẩn Unicode) + ngày sinh (hoặc tháng/năm); (b) mã học sinh; (c) trùng số điện thoại người giám hộ + năm sinh trẻ. Kết quả là **cảnh báo** kèm thông tin tối thiểu trong phạm vi quyền; tạo mới chỉ sau khi người dùng xác nhận "Đây là trẻ khác". Hệ thống KHÔNG ĐƯỢC tự gộp hồ sơ.
- **FR-006**: Chủ TT hoặc người có quyền với cả hai hồ sơ PHẢI gộp được hai hồ sơ trùng: chọn hồ sơ giữ lại; toàn bộ dữ liệu con (giám hộ, đồng ý, hồ sơ khám, hồ sơ phát triển, tài liệu, dòng thời gian, phân công) được chuyển; hồ sơ bị gộp thành "Đã gộp vào [mã]" chỉ đọc; thao tác yêu cầu xác thực lại và được ghi nhật ký. Không có thao tác "tách" trong 002: tách sau gộp nhầm theo runbook R6 đã duyệt, có sự kiện audit `ops.manual_split` (FR-074). *(Sửa 2026-12-08, D-40: trường một giá trị không còn mặc định lấy theo hồ sơ giữ lại — xem FR-006a.)*
- **FR-006a** *(mới 2026-12-08, D-40)*: Trước khi gộp, hệ thống PHẢI hiển thị **màn hình xem trước** gồm: hồ sơ giữ lại, hồ sơ bị gộp, trường giống nhau, trường còn thiếu ở hồ sơ giữ lại, **trường mâu thuẫn**, số lượng dữ liệu lịch sử sẽ chuyển (theo loại), quan hệ giám hộ/đồng ý/phân công cần xem xét. Quy tắc: giá trị giống nhau → giữ nguyên; hồ sơ giữ lại trống và hồ sơ bị gộp có → đề xuất bổ sung (người gộp bỏ chọn được); khác nhau → người gộp **bắt buộc chọn** giá trị cho từng trường mâu thuẫn. Hồ sơ khám đã xác minh không bị ghi đè (cả hai bản cùng giữ); lịch sử đánh giá, nguồn dữ liệu, người tạo được giữ nguyên; bản ghi đồng ý **không** hợp nhất (giữ nguyên từng bản theo người giám hộ, mục đích; không tạo đồng ý mới); phân công chuyển sang nhưng **không mở rộng quyền** (trùng người/vai trò thì giữ một); quan hệ giám hộ trùng người được gộp làm một và giữ trạng thái xác minh **thấp hơn** nếu hai bản khác nhau. Chỉ người có quyền với cả hai hồ sơ, cùng tổ chức; xác nhận + xác thực lại; một transaction; chống thao tác đồng thời (khóa hai hồ sơ + kiểm tra phiên bản xem trước: dữ liệu đổi sau xem trước → yêu cầu xem trước lại); audit chỉ ghi định danh, số lượng, tên trường đã chọn (không ghi giá trị).
- **FR-007**: Trẻ có trạng thái **Đã nghỉ** PHẢI chuyển sang chỉ đọc với mọi người trừ Chủ TT/quản lý chi nhánh (để mở lại hoặc chỉnh sai sót hành chính); phân công đang hiệu lực tự kết thúc; liên kết tài khoản phụ huynh bị thu hồi (FR-026); quyền xem của giáo viên/chuyên gia cũ chấm dứt.
- **FR-007a** *(mới 2026-12-08, D-39)*: Hồ sơ lịch sử của trẻ **Đã nghỉ** chỉ được xem bởi người có thẩm quyền hiện tại (Chủ TT; QL chi nhánh của đoạn theo học cuối) khi có căn cứ xử lý cho mục đích đó (nhóm dữ liệu FR-018c); giáo viên/chuyên gia đã hết phân công **không** có quyền, kể cả từng phụ trách; phụ huynh chỉ khi quan hệ giám hộ còn hiệu lực, đã xác minh và liên kết còn hiệu lực; rút đồng ý xử lý theo từng mục đích (FR-018, FR-018c), không tự động là căn cứ xóa toàn bộ hay tiếp tục dùng toàn bộ; mọi lần xem/xuất có audit. Quy tắc pháp lý cụ thể chờ NB-03 trước G3.
- **FR-008**: Trẻ quay lại học PHẢI dùng lại hồ sơ cũ (mở lại → "Đang tiếp nhận"/"Đang học"), tạo đoạn theo học mới; phân công và liên kết phụ huynh phải cấp lại.
- **FR-009**: Danh sách trẻ PHẢI tìm được theo tên (không phân biệt dấu), mã học sinh; lọc theo chi nhánh (trong phạm vi), trạng thái, người phụ trách, "chưa có người phụ trách", "chưa có đồng ý", "có hồ sơ khám chờ xác minh", "thiếu thông tin cần thiết" (FR-043a), "có quan hệ giám hộ chưa xác minh", "có yêu cầu dữ liệu đang mở" (chỉ người có quyền FR-018a). Kết quả chỉ chứa trẻ trong phạm vi quyền. Tìm kiếm trả kết quả khi gõ ≥ 2 ký tự.
- **FR-009a** *(mới 2026-12-03, lần 3 — UX founder)*: Màn hình quản lý (Chủ TT, QL chi nhánh) PHẢI gom trên một màn hình danh sách: danh sách trẻ, tìm nhanh, bộ lọc FR-009, **trạng thái hồ sơ** (theo học + trạng thái đầy đủ FR-043a), lối tắt tới phân công giáo viên/chuyên gia, chuyển chi nhánh, nhập Excel và danh sách "hồ sơ thiếu thông tin". Không có bảng xếp hạng trẻ hay giáo viên (FR-081a).

#### B. Người giám hộ và quan hệ giám hộ (MR FR-010, PB-002-02)

- **FR-010**: Mỗi trẻ PHẢI có ít nhất một người giám hộ trước khi chuyển sang "Đang học". Hồ sơ người giám hộ gồm: họ tên, số điện thoại (định dạng Việt Nam), email (tùy chọn), địa chỉ (tùy chọn), ghi chú liên lạc (giờ gọi được, ngôn ngữ).
- **FR-011**: Một người giám hộ PHẢI liên kết được với nhiều trẻ trong cùng tổ chức (anh chị em) mà không tạo bản ghi trùng; hệ thống gợi ý dùng lại theo số điện thoại/email trùng **chỉ** trong phạm vi quyền của người nhập (ngoài phạm vi: chỉ báo "đã có trong tổ chức", không hiển thị chi tiết).
- **FR-011a** *(mới 2026-12-08, D-41)*: Tab **Người giám hộ** của hồ sơ trẻ PHẢI cho người có quyền: thêm người giám hộ mới; tìm người giám hộ đã có (theo số điện thoại/email/tên, chỉ trong phạm vi FR-011) và liên kết với trẻ; khai báo loại quan hệ, thẩm quyền đồng ý, được liên hệ, liên hệ chính; xác minh quan hệ (luồng FR-016a/FR-027); sửa thông tin và quan hệ (có kiểm tra phiên bản); chuyển "Hạn chế" (thu hồi quyền, FR-013); kết thúc quan hệ; xem **lịch sử thay đổi** của quan hệ (từ audit, không lộ nội dung ngoài quyền). Quan hệ chưa xác minh không cấp quyền truy cập hồ sơ trẻ. Dùng lại API và component hiện có (wizard bước 2, "Sửa quan hệ", luồng tiếp nhận), không tạo luồng nghiệp vụ trùng.
- **FR-012**: Mỗi **quan hệ giám hộ** (người giám hộ ↔ trẻ) PHẢI có: loại quan hệ (mẹ, cha, ông/bà, anh/chị, người giám hộ hợp pháp, người chăm sóc khác), cờ **có thẩm quyền đồng ý** (người đại diện theo pháp luật — tiêu chí xác định chờ NB-03), cờ **được liên hệ**, cờ **liên hệ chính**, trạng thái (**Hiệu lực / Hạn chế / Đã kết thúc**), ngày bắt đầu/kết thúc, người ghi nhận.
- **FR-013**: Quan hệ ở trạng thái **Hạn chế** PHẢI: thu hồi ngay mọi liên kết tài khoản của người đó với trẻ; loại người đó khỏi mọi danh sách nhận thông tin về trẻ (dùng bởi 008, 009 sau này); hiển thị cảnh báo "Không cung cấp thông tin cho người này" cho nhân viên phụ trách. Lý do ghi ở mức cần thiết; không bắt buộc tải lên văn bản pháp lý.
- **FR-013a** *(mới 2026-12-03, lần 2)*: Interface "người giám hộ được nhận thông tin" (dùng bởi 008, 009) PHẢI chỉ trả quan hệ **đã xác minh**, trạng thái **Hiệu lực**, có cờ "được liên hệ", chưa kết thúc. Quan hệ chưa xác minh, "Hạn chế" hoặc "Đã kết thúc" không bao giờ có trong danh sách.
- **FR-014**: Mỗi trẻ ở trạng thái "Đang học" PHẢI có ít nhất một quan hệ "Hiệu lực" có thẩm quyền đồng ý; nếu không, hệ thống hiển thị cảnh báo trên hồ sơ và danh sách việc của quản lý (không chặn việc dạy học đã có đồng ý trước đó).

#### C. Sự đồng ý của người giám hộ (MR FR-112 phần lõi, PB-002-03)

- **FR-015**: Hệ thống PHẢI có **danh mục mục đích xử lý** có phiên bản, tối thiểu: (M1) Quản lý hồ sơ và chương trình giáo dục cá nhân; (M2) Lưu hồ sơ khám, kết quả đánh giá và thông tin sức khỏe; (M3) Ảnh của trẻ; (M4) Chia sẻ thông tin với người giám hộ qua tài khoản trực tuyến (dùng từ 009); (M5) Xử lý bằng dịch vụ AI (dùng từ 006/010; ở 002 chỉ ghi nhận, không kích hoạt xử lý nào). Nội dung và danh sách mục đích chính thức do NB-03 cung cấp; môi trường giả lập dùng nội dung mẫu đánh dấu "MẪU — CHƯA DUYỆT PHÁP LÝ". Nội dung pháp lý, thời hạn và cơ sở xử lý: **chờ xác nhận trước G3 (NB-03)**. Spec và giao diện KHÔNG ĐƯỢC tuyên bố hệ thống "tuân thủ" một văn bản pháp luật cụ thể.
- **FR-016**: Người có quyền PHẢI ghi nhận được **bản ghi đồng ý** cho một trẻ: người giám hộ cho đồng ý (chỉ chọn được quan hệ **Hiệu lực**, có thẩm quyền đồng ý và **đã xác minh** theo V1 — FR-027a), các mục đích đồng ý / không đồng ý (từng mục riêng, không gộp một ô "đồng ý tất cả" mặc định), phiên bản văn bản đồng ý, hình thức (giấy ký tay có bản chụp / xác nhận trực tiếp có biên bản), ngày ký, người ghi nhận, bản chụp đính kèm (tùy chọn nhưng được khuyến nghị). Bản ghi đồng ý là bất biến; thay đổi = bản ghi mới.
- **FR-016a** *(mới 2026-12-03, lần 2)*: Luồng tiếp nhận PHẢI cho phép QL chi nhánh/Chủ TT **xác minh quan hệ giám hộ (V1) rồi ghi nhận đồng ý trong cùng một buổi** (một luồng liền mạch, không phải mở hai màn hình). Hành chính ghi nhận được đồng ý chỉ khi quan hệ đã được người có thẩm quyền xác minh trước đó.
- **FR-017**: Hệ thống PHẢI **chặn** thao tác khi thiếu đồng ý tương ứng, ở tầng nghiệp vụ (không chỉ ở giao diện):
  - thiếu M1 → chặn nhập/sửa mọi nội dung S2 (FR-025), mốc phát triển, phân công chuyên môn mới; cho phép lưu hồ sơ cơ bản, người giám hộ và trạng thái "Đang tiếp nhận" (cần để có đối tượng ghi nhận đồng ý);
  - thiếu M2 → chặn tạo hồ sơ khám, tải tài liệu loại y tế, nhập lưu ý an toàn có nội dung sức khỏe;
  - thiếu M3 → chặn tải ảnh của trẻ;
  - M4, M5 → hệ thống cung cấp trạng thái đồng ý qua interface công khai để 009, 006, 010 tự kiểm tra trước khi xử lý.
  Trẻ không thể chuyển sang "Đang học" khi chưa có M1. Kiểm tra căn cứ xử lý PHẢI qua **một điểm kiểm tra dùng chung** ở tầng nghiệp vụ, mặc định **từ chối** khi không xác định được trạng thái (fail-closed). Trong 002, căn cứ duy nhất hệ thống công nhận là đồng ý còn hiệu lực theo mục đích; ngoại lệ duy nhất là **xác nhận căn cứ do người chịu trách nhiệm ghi** cho lưu ý an toàn thiết yếu sau khi rút đồng ý (FR-018c — cơ chế làm ngay với dữ liệu giả lập; danh mục căn cứ chính thức chờ NB-03 trước G3); căn cứ xử lý khác chỉ thêm sau khi NB-03 xác nhận.
- **FR-017a** *(mới 2026-12-03)*: Interface trạng thái đồng ý PHẢI trả **"không được phép xử lý AI"** cho trẻ khi một trong các điều kiện sau đúng: chưa có M5 hiệu lực; M5 đã rút hoặc mâu thuẫn (FR-020); tổ chức chưa bật "dữ liệu thật" mà trẻ không phải dữ liệu giả lập (FR-069). 002 không gọi dịch vụ AI nào; có test tự động chứng minh interface trả "chặn" ở mọi điều kiện trên. Khi feature sau được phép xử lý, chỉ nhận dữ liệu tối thiểu qua contract "Góc nhìn tối thiểu cho AI"; dữ liệu bí danh hóa KHÔNG ĐƯỢC gọi là ẩn danh.
- **FR-017b** *(mới 2026-12-03, lần 3 — FQ-4/6)*: Consent gate PHẢI được kiểm tra lại **khi tác vụ nền chạy**, không chỉ lúc tạo: (a) lúc job bắt đầu; (b) tại mỗi **điểm kiểm tra** trong job (trước mỗi khối ghi, trước khi tạo tệp kết quả, trước khi gửi dữ liệu ra ngoài module); (c) ngay trước bước ghi cuối. Khi gate trả "không cho phép" (rút đồng ý, mâu thuẫn, khóa dữ liệu thật), job đang chờ bị hủy khi tới lượt và job đang chạy dừng tại điểm kiểm tra kế tiếp: không ghi thêm dữ liệu thuộc mục đích đó, phần đã ghi xử lý theo FR-018c, trạng thái ghi rõ "Dừng do thay đổi đồng ý", có audit `consent.gate.denied` (không chứa dữ liệu trẻ). Áp dụng cho job 002 xử lý dữ liệu theo mục đích (áp dụng lô nhập — M1; xử lý ảnh của trẻ — M3; job khác đọc dữ liệu trẻ chịu RLS theo mức tại lúc truy vấn) và là contract bắt buộc cho job AI của 006/010 (M5).
- **FR-018**: Người có quyền PHẢI ghi nhận được **rút đồng ý** cho từng mục đích (người rút, ngày, hình thức, người ghi nhận). Sau khi rút: thao tác mới thuộc mục đích đó bị chặn ngay; dữ liệu đã có thuộc mục đích đó bị **ẩn** khỏi mọi người dùng trừ Chủ TT và người được giao xử lý (ngoại lệ duy nhất: nhóm 1 của FR-018c), được đánh dấu "chờ xử lý theo yêu cầu rút đồng ý", và xuất hiện trong danh sách việc có hạn xử lý; việc xóa/giữ lại thực hiện theo runbook thủ công cho tới khi 014 có chức năng tự phục vụ. Việc cần xử lý là mục loại "Xử lý sau rút đồng ý" trong sổ yêu cầu dữ liệu (FR-018a). Dữ liệu đã có được xử lý theo **nhóm dữ liệu** ở FR-018c (founder FQ-4/6); không tự động xóa dữ liệu nào khi rút đồng ý; không mặc định tiếp tục xử lý toàn bộ dữ liệu sau khi rút.
- **FR-018a** *(mới 2026-12-03)*: Hệ thống PHẢI có **sổ yêu cầu dữ liệu** do nhân viên ghi nhận (Chủ TT, QL chi nhánh, Hành chính trong phạm vi chi nhánh). Loại yêu cầu: truy cập, chỉnh sửa, xuất, xóa; và loại hệ thống tạo **"Xử lý sau rút đồng ý"** (FR-018). Mỗi yêu cầu có: trẻ, người yêu cầu (chọn từ quan hệ giám hộ), kênh nhận (trực tiếp / giấy / điện thoại / email), ngày nhận, **hạn xử lý** (mặc định 30 ngày từ ngày nhận, cấu hình được ở tổ chức; giá trị chờ xác nhận trước G3 — NB-03), **người xử lý** được giao, **trạng thái** (Mới → Đang xác minh người yêu cầu → Đang xử lý → Hoàn tất / Từ chối có lý do), kết quả, bước runbook đã dùng. Danh sách việc của người xử lý và QL chi nhánh hiển thị yêu cầu còn ≤ 7 ngày tới hạn và quá hạn. Chỉ Chủ TT/QL chi nhánh đóng được yêu cầu. Mọi thay đổi được audit. Thực hiện yêu cầu dùng chức năng sẵn có: xuất → FR-066; chỉnh sửa → sửa/đính chính (FR-036); xóa → FR-064 + runbook. Phụ huynh tự gửi yêu cầu trực tuyến thuộc 014.
- **FR-018b** *(mới 2026-12-03)*: 002 PHẢI bàn giao **runbook thủ công** cho phần chưa tự động hóa, tối thiểu: (R1) xử lý yêu cầu truy cập/xuất; (R2) chỉnh sửa dữ liệu theo yêu cầu; (R3) xóa hồ sơ/dữ liệu theo yêu cầu; (R4) xử lý dữ liệu sau khi rút đồng ý; (R5) xác minh, thay đổi, thu hồi quan hệ giám hộ; (R6) tách hồ sơ gộp nhầm. Mỗi runbook ghi: ai thực hiện, các bước, bằng chứng tối thiểu cần lưu, sự kiện audit, hạn xử lý. Phần pháp lý trong runbook đánh dấu "chờ xác nhận trước G3 (NB-03)".
- **FR-018c** *(mới 2026-12-03, lần 3 — FQ-4/6; quy tắc pháp lý cụ thể chờ NB-03 trước G3)*: Khi rút đồng ý, dữ liệu đã có được phân loại 5 nhóm và xử lý như sau:
  1. **An toàn thiết yếu** — chỉ mục lưu ý an toàn có cờ `essential_safety` (do Chuyên gia phụ trách, QL chi nhánh hoặc Chủ TT đặt, có lý do; **không** mặc định cho dữ liệu giáo dục hay mọi lưu ý an toàn). Khi mục đích liên quan (M1, hoặc M2 nếu có nội dung sức khỏe) bị rút: mục chuyển trạng thái **"Cần rà soát"**, ghi **người chịu trách nhiệm xem xét** (mặc định QL chi nhánh của trẻ), xuất hiện đầu danh sách việc. Mục chỉ **tiếp tục hiển thị** cho người được phân công khi người chịu trách nhiệm đã **xác nhận căn cứ xử lý** (ghi chú căn cứ 10–300 ký tự, không chứa nội dung hồ sơ, có audit); khi hiển thị chỉ gồm thông tin tối thiểu (nội dung lưu ý, không chi tiết sức khỏe kèm theo), luôn kèm huy hiệu "Cần rà soát". Chưa xác nhận → ẩn như nhóm 2/3. **Không tự động xóa.** Kết thúc rà soát: giữ (căn cứ đã xác nhận) hoặc ẩn/xóa theo runbook R4.
  2. **Hồ sơ khám** (S3M, S3, tài liệu y tế, lưu ý có nội dung sức khỏe không thuộc nhóm 1) — rút M2: ẩn khỏi mọi người trừ Chủ TT và người xử lý; khuyến nghị chia sẻ tự thu hồi (FR-033c); không tạo mới.
  3. **Dữ liệu giáo dục** (S2, S2-GĐ, mốc, đánh giá giáo dục đã có) — rút M1: ẩn khỏi mọi người trừ Chủ TT và người xử lý; không thêm/sửa.
  4. **Dữ liệu phục vụ AI** — rút M5: gate trả "không cho phép"; job AI đang chờ/đang chạy dừng theo FR-017b. 002 không có xử lý AI; contract và test chứng minh.
  5. **Dữ liệu lịch sử cần lưu theo nghĩa vụ** (nhật ký kiểm toán, bản ghi đồng ý/rút, sổ yêu cầu dữ liệu, sự kiện dòng thời gian mức S1) — giữ nguyên, chỉ người có quyền xem; không sửa, không xóa; thời hạn lưu theo NB-03/014.
  Mọi thay đổi trạng thái nhóm 1–3 đi qua mục "Xử lý sau rút đồng ý" (FR-018a) và runbook R4; mỗi quyết định có audit.
- **FR-019**: Khi danh mục mục đích hoặc văn bản đồng ý có phiên bản mới, quản lý PHẢI lọc được trẻ đang có đồng ý theo phiên bản cũ; đồng ý cũ giữ hiệu lực cho tới khi có quyết định khác (từ NB-03).
- **FR-020**: Khi có hai người giám hộ có thẩm quyền đồng ý cho kết quả khác nhau với cùng mục đích, hệ thống PHẢI coi mục đích đó là **chưa đồng ý/đã rút** và cảnh báo quản lý (giả định thận trọng, chờ NB-03).

#### D. Phân công và quyền theo từng trẻ (MR FR-003, 001/FR-008, PB-002-04)

- **FR-021**: Quản lý chi nhánh (chi nhánh của trẻ) và Chủ TT PHẢI phân công được người phụ trách cho trẻ với **vai trò chăm sóc**: Giáo viên chính, Giáo viên, Chuyên gia phụ trách, Chuyên gia tư vấn; kèm ngày bắt đầu, ngày kết thúc (tùy chọn), người phân công. Mỗi trẻ có tối đa **một** Chuyên gia phụ trách và **một** Giáo viên chính đang hiệu lực. Người được phân công PHẢI đang có vai trò tương ứng (Giáo viên / Chuyên gia) **đang hiệu lực** với phạm vi bao gồm chi nhánh của trẻ (hoặc toàn tổ chức với Chuyên gia).
- **FR-022**: Phân công PHẢI là nguồn quyền theo từng trẻ cho Giáo viên và Chuyên gia (cung cấp cho cơ chế quyền theo đối tượng của 001). Quyền mất **ngay ở thao tác kế tiếp** khi: phân công kết thúc, vai trò bị thu hồi, tư cách thành viên bị vô hiệu hóa, trẻ chuyển chi nhánh ra ngoài phạm vi, trẻ "Đã nghỉ".
- **FR-023**: Lịch sử phân công PHẢI được giữ đầy đủ (không xóa dòng); kết thúc phân công là ghi ngày kết thúc.
- **FR-024**: Mỗi trẻ "Đang học" NÊN có ít nhất 1 giáo viên và 1 chuyên gia phụ trách; thiếu → hiện trong danh sách việc "Trẻ chưa có người phụ trách" của quản lý chi nhánh.
- **FR-025**: Quyền xem PHẢI được kiểm tra theo **từng phần hồ sơ** với 4 mức nhạy cảm, áp dụng thống nhất cho màn hình, tìm kiếm, dòng thời gian, xuất dữ liệu, tệp và interface cho feature khác:
  - **S0 — Thông tin tối thiểu**: họ tên, mã, tuổi, chi nhánh, trạng thái, người phụ trách.
  - **S1 — Hành chính**: ngày sinh đầy đủ, người giám hộ và liên hệ, lịch sử theo học, đồng ý (trạng thái).
  - **S2 — Giáo dục**: hồ sơ phát triển, kết quả đánh giá giáo dục đã có, điểm mạnh, sở thích, động lực, nhu cầu hỗ trợ, lưu ý an toàn, cách hỗ trợ hữu ích, hoạt động/phương pháp đã áp dụng, yếu tố môi trường, mong muốn gia đình, mốc phát triển, tài liệu loại giáo dục.
  - **S3 — Sức khỏe/chẩn đoán**: hồ sơ khám, kết quả đánh giá từ cơ sở ngoài, tài liệu loại y tế.
  Ma trận quyền mặc định theo mục "Ma trận quyền 002". Tổ chức KHÔNG ĐƯỢC cấu hình rộng hơn ma trận mặc định ở 002.
- **FR-025a** *(mới 2026-12-03, lần 2; founder xác nhận FQ-1, lần 3)*: Trong S2 có nhóm con **S2-GĐ (nhạy cảm gia đình)**: yếu tố môi trường nhóm "bối cảnh gia đình" và "thói quen sinh hoạt ở nhà", và mong muốn gia đình **chưa** đánh dấu "chia sẻ với giáo viên". Chỉ Chuyên gia được phân công, QL chi nhánh và Chủ TT thấy S2-GĐ; Giáo viên không thấy (kể cả tiêu đề, số lượng). Mọi phần S2 khác (FR-038 → FR-040b, FR-047) Giáo viên được phân công xem được.

#### E. Xác minh quan hệ giám hộ và liên kết tài khoản phụ huynh (D-27, 001/FR-008a, PB-002-12)

- **FR-026**: Người có quyền PHẢI liên kết được một tài khoản có vai trò Phụ huynh (001) với một quan hệ giám hộ "Hiệu lực" của trẻ. Liên kết có trạng thái **Chờ xác minh → Đã xác minh → Đã thu hồi** (và **Bị từ chối** từ "Chờ xác minh"). Chỉ liên kết **Đã xác minh** mới cấp quyền xem trẻ, và chỉ khi tài khoản đang có vai trò Phụ huynh với phạm vi bao gồm chi nhánh hiện tại của trẻ (001/FR-008a).
- **FR-027**: Xác minh PHẢI ghi: người xác minh, phương thức, **loại** bằng chứng đã đối chiếu (ví dụ giấy khai sinh của trẻ, quyết định giám hộ, giấy tờ tùy thân của người giám hộ), thời điểm, ghi chú. Hệ thống KHÔNG ĐƯỢC lưu số giấy tờ hay bản sao giấy tờ tùy thân. Người xác minh KHÔNG ĐƯỢC là chính chủ tài khoản được liên kết. Người được xác minh: **Quản lý chi nhánh** (trẻ thuộc chi nhánh trong phạm vi) hoặc **Chủ TT**; Hành chính không được xác minh. Danh mục phương thức: (V1) **Gặp trực tiếp, đối chiếu bản gốc giấy tờ** — được bật; (V2) **Dựa trên hồ sơ nhập học đã kiểm tra trước đó** — có trong danh mục nhưng **khóa** (FR-027b). Danh mục bằng chứng chấp nhận được do NB-03 xác nhận. Hệ thống KHÔNG ĐƯỢC tạo liên kết hay cấp quyền tự động chỉ vì trùng email, số điện thoại hoặc tên; gợi ý trùng (FR-011) chỉ là gợi ý.
- **FR-027a** *(mới 2026-12-03)*: Mỗi quan hệ giám hộ PHẢI có **trạng thái xác minh quan hệ**: **Chưa xác minh** (mặc định cho mọi quan hệ, kể cả quan hệ nhập từ Excel) → **Đã xác minh**. Xác minh quan hệ theo FR-027 (người, phương thức, loại bằng chứng, thời điểm). Liên kết tài khoản chỉ chuyển "Đã xác minh" khi quan hệ đã xác minh và tài khoản được xác nhận thuộc đúng người giám hộ đó (làm được trong cùng một thao tác). Một trẻ có nhiều người giám hộ; một người giám hộ có nhiều trẻ; mỗi quan hệ xác minh riêng.
- **FR-027b** *(mới 2026-12-03)*: Phương thức V2 và mọi thao tác **xác minh hàng loạt** (nhiều quan hệ trong một thao tác) PHẢI bị khóa ở cấp nền tảng, mặc định tắt. Chỉ founder mở khóa (có audit) sau khi quy trình được phê duyệt dựa trên kiểm chứng với 7 chi nhánh và chuyên gia pháp lý, trước khi dùng với dữ liệu thật. Khi mở khóa, mỗi quan hệ vẫn lưu riêng người xác minh, phương thức, bằng chứng tối thiểu.
- **FR-028**: Đổi loại quan hệ hoặc cờ "có thẩm quyền đồng ý" của quan hệ đã xác minh PHẢI đưa quan hệ về "Chưa xác minh" và liên kết tài khoản về "Chờ xác minh" ngay. Liên kết PHẢI bị thu hồi (tự động hoặc bởi người có quyền, có lý do) khi: quan hệ giám hộ kết thúc hoặc chuyển "Hạn chế"; người giám hộ yêu cầu; trẻ "Đã nghỉ" hoặc "Đã gộp" (liên kết được chuyển sang hồ sơ giữ lại ở trạng thái "Chờ xác minh"); tài khoản bị vô hiệu hóa. Thu hồi có hiệu lực ở thao tác kế tiếp.
- **FR-029**: Trong 002, phụ huynh có liên kết đã xác minh chỉ xem được trang **"Con của tôi" tối thiểu**: họ tên, tên thường gọi, chi nhánh, trạng thái theo học, tên giáo viên/chuyên gia phụ trách, và trạng thái các đồng ý của chính trẻ đó. Nội dung khác chia sẻ cho phụ huynh thuộc 009.
- **FR-030**: Mọi lần tạo liên kết, xác minh, từ chối, thu hồi PHẢI được ghi nhật ký và gửi thông báo trong ứng dụng cho tài khoản phụ huynh liên quan (không chứa dữ liệu trẻ ngoài tên gọi).

#### F. Hồ sơ khám và kết quả đánh giá từ cơ sở bên ngoài (MR FR-011, MR FR-111, PB-002-05)

- **FR-031**: Người có quyền PHẢI tạo được **hồ sơ khám/đánh giá ngoài** gồm: loại (Chẩn đoán / Đánh giá phát triển / Đánh giá chuyên ngành — ví dụ ngôn ngữ, vận động, thính lực, thị lực / Khác), tên cơ sở, loại cơ sở (bệnh viện, phòng khám, trung tâm đánh giá, khác), người thực hiện (tùy chọn), ngày khám, **kết quả chép nguyên văn** theo tài liệu, **khuyến nghị chuyên môn** của cơ sở, tên công cụ đánh giá nếu tài liệu có ghi (chỉ là tên — không lưu bộ câu hỏi hay thang điểm có bản quyền), mã phân loại bệnh nếu tài liệu có ghi, tệp đính kèm, nguồn cung cấp (phụ huynh cung cấp / cơ sở gửi trực tiếp), người nhập. Hồ sơ loại **Chẩn đoán** chỉ được ghi nhận với nguồn **phụ huynh cung cấp** (Hiến chương I: kết quả chẩn đoán chỉ ghi nhận từ hồ sơ do người giám hộ cung cấp); "cơ sở gửi trực tiếp" chỉ dùng cho các loại còn lại.
- **FR-032**: Hệ thống KHÔNG ĐƯỢC tạo, gợi ý, suy diễn, chuẩn hóa thành nhãn chẩn đoán, hoặc thay đổi kết quả khám/đánh giá. Mọi hiển thị kết quả PHẢI kèm "Theo [cơ sở], ngày [dd/mm/yyyy]" và trạng thái xác minh. Nhận xét chuyên môn của chuyên gia trung tâm (nếu có) PHẢI là trường riêng, gắn nhãn "Nhận xét của chuyên gia trung tâm", không thay thế kết quả của cơ sở.
- **FR-033**: Quyền xem nội dung S3 (hồ sơ khám, tài liệu y tế) PHẢI theo quy tắc sau:
  - **Chuyên gia phụ trách** trẻ: xem đầy đủ. **Chuyên gia tư vấn** được phân công: chỉ siêu dữ liệu; xem nội dung qua **mở có lý do** (FR-033a). *(Founder xác nhận FQ-2, lần 3.)* Chuyên gia không được phân công (kể cả phạm vi toàn tổ chức): không thấy S3.
  - **Chủ TT** (toàn tổ chức) và **QL chi nhánh** (trẻ thuộc chi nhánh trong phạm vi): mặc định chỉ thấy **siêu dữ liệu** (loại, cơ sở, ngày khám, trạng thái xác minh, người xác minh); xem nội dung chỉ qua **mở có lý do** (FR-033a). Người tạo hồ sơ khám thấy nội dung mình đang nhập trong phiên tạo; xem lại sau đó theo quy tắc này.
  - **Giáo viên được phân công**: chỉ thấy **khuyến nghị đã được chia sẻ** (FR-033c, kèm cơ sở, ngày); không thấy kết quả, mã phân loại, tên công cụ, tệp y tế, khuyến nghị chưa chia sẻ, kể cả siêu dữ liệu S3. Phần S2 giáo viên thấy theo FR-025a.
  - **Hành chính/Kế toán**, **Phụ huynh** (ở 002), **QT SaaS**: không thấy S3, kể cả siêu dữ liệu.
- **FR-033a** *(mới 2026-12-03)*: **Mở có lý do**: trước khi xem nội dung S3, Chủ TT/QL chi nhánh/Chuyên gia tư vấn được phân công PHẢI chọn một lý do trong danh mục cố định — (1) Đối chiếu/xác minh hồ sơ; (2) Xử lý yêu cầu dữ liệu của người giám hộ (gắn mã yêu cầu FR-018a); (3) Giải quyết khiếu nại hoặc sự việc an toàn; (4) Phối hợp chuyên môn khi trẻ chưa có chuyên gia phụ trách; (5) Xuất trọn bộ hồ sơ trẻ (FR-066) — và nhập ghi chú bắt buộc (10–200 ký tự, hướng dẫn không ghi nội dung hồ sơ). Quyền xem có hiệu lực cho **một trẻ** trong tối đa **30 phút** hoặc tới khi rời hồ sơ; hết hạn phải chọn lại; mỗi người dùng chỉ có một phiên mở có lý do đang hiệu lực (mở trẻ khác thì phiên cũ kết thúc). Mỗi lần mở ghi audit (người, trẻ, lý do, ghi chú, thời điểm). Chủ TT xem được danh sách các lần mở có lý do của toàn tổ chức. **Điều kiện (FQ-2):** chỉ người **đã có** grant phù hợp với **trẻ đó** được mở — Chủ TT; QL chi nhánh có chi nhánh hiện tại của trẻ trong phạm vi; Chuyên gia tư vấn có phân công hiệu lực với trẻ. Lý do không tạo quyền: người khác (Giáo viên, Chuyên gia không được phân công hoặc phân công đã kết thúc, QL chi nhánh khác, Hành chính, Phụ huynh) gửi lý do vẫn bị từ chối (như ngoài phạm vi, có audit `access.denied`), và tầng dữ liệu không cho tạo phiên hay đọc S3 (FR-033b). Phiên đang mở mất hiệu lực ngay khi grant nền mất (kết thúc phân công, đổi vai trò đang chọn, trẻ chuyển chi nhánh).
- **FR-033b** *(mới 2026-12-03)*: Quyền S0–S3 PHẢI được thực thi ở **tầng nghiệp vụ** VÀ **tầng dữ liệu** (chính sách RLS hoặc hàm truy cập có kiểm tra phân công, liên kết đã xác minh, phiên mở có lý do còn hiệu lực). Ẩn trên giao diện không được tính là kiểm soát quyền. Truy vấn nội dung S3 bằng role ứng dụng thiếu điều kiện PHẢI trả 0 dòng.
- **FR-033c** *(mới 2026-12-03, lần 2)*: **Khuyến nghị chia sẻ với giáo viên**: Chuyên gia phụ trách PHẢI đánh dấu được "chia sẻ với giáo viên" cho khuyến nghị của hồ sơ khám **đã xác minh**, kèm câu chữ đã biên tập (≤ 1.000 ký tự, mặc định chép từ khuyến nghị gốc để sửa), hiển thị "Theo [cơ sở], ngày [dd/mm/yyyy]". Câu chữ KHÔNG ĐƯỢC chứa kết quả, chẩn đoán hay mã phân loại (giao diện nhắc; người chia sẻ chịu trách nhiệm). **Nguồn (FQ-7):** bản chia sẻ PHẢI lưu liên kết tới hồ sơ khám nguồn và **phiên bản gốc** (id hồ sơ, số phiên bản, mã băm khuyến nghị gốc lúc chia sẻ); trước khi chia sẻ hoặc sửa, Chuyên gia phụ trách PHẢI xác nhận rõ "câu chữ không làm sai lệch nội dung chuyên môn"; nguồn đã đổi phiên bản kể từ lúc mở màn hình → yêu cầu xem lại trước khi lưu. Người có quyền S3 mở được bản nguồn đúng phiên bản từ bản chia sẻ; Giáo viên chỉ thấy câu chữ và "Theo [cơ sở], ngày …". Bản chia sẻ là S2 cho Giáo viên được phân công, có lịch sử sửa; tự thu hồi khi hồ sơ gốc bị đính chính, thay thế hoặc ẩn do rút M2. Chia sẻ, sửa, thu hồi đều có audit.
- **FR-034**: Hồ sơ khám có trạng thái xác minh: **Chưa xác minh → Đã xác minh** hoặc **Không xác minh được**; và **Đã được thay thế** khi có hồ sơ mới cùng loại được đánh dấu thay thế. Xác minh nghĩa là đã đối chiếu với tài liệu gốc/bản sao có xác nhận do người giám hộ hoặc cơ sở cung cấp — **không** phải đánh giá chuyên môn lại kết quả. Lưu người xác minh, thời điểm, loại tài liệu đã đối chiếu, ghi chú.
- **FR-035** *(sửa 2026-12-03, lần 2)*: Người được xác minh: **Chuyên gia phụ trách** trẻ; **Chuyên gia tư vấn** được phân công hoặc **Chủ TT** qua mở có lý do (FR-033a). Tổ chức có cấu hình "xác minh bởi người thứ hai" (mặc định **bật**): người tạo hồ sơ không được tự xác minh.
- **FR-036**: Hồ sơ đã xác minh là **bất biến**. Sửa sai chép nhầm chỉ qua **bản đính chính** (lý do bắt buộc, giữ bản trước, cần xác minh lại). Kết quả mới chỉ được ghi nhận bằng hồ sơ mới (Hiến chương I).
- **FR-037**: Phần "Kết quả khám/đánh giá" PHẢI hiển thị lịch sử theo thời gian; phần tóm tắt trên hồ sơ trẻ CHỈ lấy từ hồ sơ **đã xác minh** gần nhất của mỗi loại. Hồ sơ chưa xác minh được hiển thị khác biệt rõ (huy hiệu "Chưa xác minh") và KHÔNG ĐƯỢC cung cấp cho feature khác như dữ liệu chính thức.

#### G. Hồ sơ phát triển, điểm mạnh, sở thích, nhu cầu hỗ trợ (MR FR-012, PB-002-06)

- **FR-038**: Hồ sơ phát triển PHẢI có 9 lĩnh vực theo dõi: Giao tiếp và ngôn ngữ; Tương tác xã hội; Chơi và tham gia hoạt động; Tự phục vụ; Vận động; Kỹ năng học tập; Điều hòa cảm xúc; Khả năng thích nghi; Nhu cầu hỗ trợ cảm giác. Mỗi lĩnh vực có: mô tả hiện trạng (văn bản), điều trẻ làm được tốt, khó khăn/nhu cầu hỗ trợ trong lĩnh vực, nguồn thông tin (bắt buộc), ngày ghi nhận. Danh mục lĩnh vực có **mã ổn định** để 003/004/007 ánh xạ.
- **FR-038a** *(mới 2026-12-03)*: Người có quyền sửa hồ sơ phát triển PHẢI nhập được **kết quả đánh giá giáo dục đã có** (đánh giá từ trước hoặc từ nơi khác, ví dụ trường/trung tâm cũ): đơn vị/người đánh giá, ngày đánh giá, tên công cụ nếu tài liệu ghi (chỉ tên, không lưu bộ câu hỏi/thang điểm có bản quyền), tóm tắt kết quả bằng lời hoặc chép nguyên văn, nguồn "Đánh giá giáo dục" (bắt buộc), tệp tùy chọn (loại "Hồ sơ học tập/giáo dục cũ", S2). Bản ghi là S2, bất biến sau khi lưu (sửa = bản đính chính). **Ranh giới với 004:** 002 không tạo đánh giá đầu vào của trung tâm, không có thang mức hỗ trợ (D-18); 002 chỉ cung cấp chỗ hiển thị trong tab "Đánh giá phát triển" và loại sự kiện `assessment.*` để 004 gắn đánh giá đầu vào của trung tâm.
- **FR-039**: Bốn mục còn lại của MR FR-012 PHẢI có cấu trúc riêng: **Điểm mạnh** (danh sách: nội dung, lĩnh vực liên quan tùy chọn, nguồn); **Sở thích** (danh sách: nội dung, nhóm — đồ vật, hoạt động, nhân vật/chủ đề, giác quan, khác —, mức độ "rất thích/thích", ghi chú "dùng làm phần thưởng/động lực", nguồn); **Yếu tố môi trường** (4 nhóm: bối cảnh gia đình, thói quen sinh hoạt ở nhà — S2-GĐ; ngôn ngữ ở nhà, yếu tố dễ gây khó chịu/kích hoạt — S2; FR-025a); **Mong muốn của gia đình** (danh sách ưu tiên, ngày ghi nhận, người giám hộ nêu, cờ "chia sẻ với giáo viên" mặc định tắt, do Chuyên gia phụ trách/QL chi nhánh/Chủ TT đặt).
- **FR-039a** *(mới 2026-12-03)*: **Động lực tham gia hoạt động** PHẢI là danh sách có cấu trúc: điều giúp trẻ bắt đầu/duy trì tham gia, nhóm (đồ vật/hoạt động ưa thích, khen ngợi/tương tác, được lựa chọn, báo trước/lịch trực quan, khác), mô tả, nguồn, trạng thái (đang áp dụng / không còn).
- **FR-040**: **Nhu cầu hỗ trợ** PHẢI là danh sách có cấu trúc: loại (giao tiếp, cảm giác, hành vi, vận động, học tập, sinh hoạt, **lưu ý an toàn/sức khỏe**), mô tả, cách hỗ trợ hiệu quả đã biết (hiển thị các mục FR-040b gắn với nhu cầu), nguồn, trạng thái (đang áp dụng / không còn). Mục "lưu ý an toàn/sức khỏe" (ví dụ dị ứng, cách trấn an khi quá tải) hiển thị nổi bật cho mọi người được phân công, và cần đồng ý M2 nếu có nội dung sức khỏe.
- **FR-040a** *(mới 2026-12-03)*: **Hoạt động/phương pháp đã áp dụng** PHẢI là danh sách: tên/mô tả (văn bản), nơi áp dụng (tại trung tâm / nơi khác / ở nhà), khoảng thời gian, nhận xét kết quả bằng lời, nguồn. Hệ thống không đánh giá hiệu quả và không khuyến nghị phương pháp (thư viện thuộc 003, đề xuất thuộc 010).
- **FR-040b** *(mới 2026-12-03)*: **Cách hỗ trợ từng được ghi nhận là hữu ích** PHẢI là mục riêng: mô tả, bối cảnh, gắn tùy chọn với nhu cầu hỗ trợ hoặc lĩnh vực, nguồn, ngày ghi nhận, trạng thái. "Hữu ích" là ghi nhận của người nhập, không phải kết luận chuyên môn.
- **FR-041**: Mỗi lần lưu hồ sơ phát triển hoặc danh sách ở FR-038a–FR-040b PHẢI tạo **phiên bản** (người cập nhật, thời điểm, nguồn, nội dung thay đổi); người có quyền xem được lịch sử và so sánh hai phiên bản dạng "thêm/bớt/sửa". Không có xóa cứng mục; "không còn đúng" = kết thúc mục.
- **FR-042** *(sửa 2026-12-03)*: Mọi mục thông tin hồ sơ (FR-038 → FR-040b, FR-047) PHẢI có **nguồn** thuộc danh mục có mã ổn định: (N1) **Cơ sở chuyên môn bên ngoài** — chẩn đoán/kết luận, chỉ dùng cho nội dung lấy từ hồ sơ khám; (N2) **Đánh giá giáo dục**; (N3) **Giáo viên quan sát**; (N4) **Phụ huynh cung cấp**; (N5) **Nhận định chuyên gia**; (N6) **AI đề xuất** — có trong danh mục nhưng **khóa** ở 002, không chọn thủ công được (dùng từ 006/010 sau khi con người duyệt). Không cho lưu khi thiếu nguồn.
- **FR-043** *(sửa 2026-12-03)*: Mỗi lĩnh vực/nhóm thông tin PHẢI có trạng thái tường minh: **Có dữ liệu**, **Chưa biết** (đã hỏi, chưa ai biết), **Chưa đánh giá**, **Chưa có dữ liệu** (mặc định). Lưu ý an toàn có thêm "Không có lưu ý" (người có quyền xác nhận), khác với "Chưa có dữ liệu". Hệ thống không tự điền, không suy đoán. Tạo hồ sơ lần đầu KHÔNG bắt buộc nhập các nhóm này.
- **FR-043a** *(mới 2026-12-03)*: Mỗi hồ sơ PHẢI hiển thị **trạng thái đầy đủ**: danh sách cố định nhóm thông tin cần thiết — người giám hộ có thẩm quyền đồng ý (đã xác minh), đồng ý M1, giáo viên và chuyên gia phụ trách, lưu ý an toàn (có hoặc "Không có lưu ý"), ≥ 1 điểm mạnh, ≥ 1 sở thích, ≥ 1 nhu cầu hỗ trợ, ≥ 3/9 lĩnh vực phát triển không ở "Chưa có dữ liệu". Hiển thị "x/8 nhóm" và danh sách thiếu kèm nút bổ sung; người xem chỉ thấy nhóm mình có quyền. Đây là chỉ báo đầy đủ, không phải đánh giá chất lượng hay mức độ của trẻ. Hồ sơ "Đang học" thiếu nhóm cần thiết hiển thị cảnh báo trên Tổng quan và danh sách việc của QL chi nhánh.
- **FR-044**: Giáo viên được phân công PHẢI thêm được sở thích, điểm mạnh, động lực, cách hỗ trợ hữu ích, mốc phát triển với nhãn "Giáo viên quan sát" bằng tối đa 1 trường nhập văn bản + các nút chọn nhanh. Sửa mô tả hiện trạng các lĩnh vực và mong muốn gia đình chỉ do Chuyên gia phụ trách (hoặc quản lý khi được ủy quyền theo ma trận).

#### H. Dòng thời gian phát triển (MR FR-013, PB-002-07)

- **FR-045**: Hệ thống PHẢI cung cấp **khung dòng thời gian dùng chung**: mỗi sự kiện có loại (từ danh mục mà mỗi feature đăng ký), ngày xảy ra, ngày ghi, mức nhạy cảm (S0–S3), nguồn (danh mục FR-042 + "Hệ thống"), người ghi, tóm tắt ngắn không chứa dữ liệu S3, tham chiếu tới đối tượng gốc (để mở chi tiết qua quyền của feature sở hữu).
- **FR-046**: 002 PHẢI phát sinh sự kiện cho: tạo hồ sơ; đổi trạng thái theo học; chuyển chi nhánh; thêm/kết thúc phân công; thêm hồ sơ khám, xác minh, đính chính, thay thế; cập nhật hồ sơ phát triển; thêm tài liệu; ghi nhận/rút đồng ý (sự kiện S1, chỉ quản lý thấy); mốc phát triển thủ công.
- **FR-047**: Giáo viên/Chuyên gia phụ trách PHẢI ghi được **mốc phát triển/sự kiện quan trọng** (1 câu, ngày xảy ra, lĩnh vực tùy chọn, nguồn); sửa mốc giữ lịch sử.
- **FR-048**: Dòng thời gian PHẢI lọc được theo loại, khoảng thời gian, lĩnh vực; chỉ hiển thị sự kiện mà người xem có quyền ở mức nhạy cảm tương ứng — sự kiện không có quyền bị ẩn hoàn toàn (không hiển thị tiêu đề hay số lượng).
- **FR-049**: Sự kiện dòng thời gian là bất biến về mặt lịch sử; thay đổi đối tượng gốc tạo sự kiện mới, không sửa sự kiện cũ.

#### I. Tài liệu đính kèm (MR FR-111, 001/FR-031, 001/FR-031a)

- **FR-050**: Người có quyền PHẢI đính kèm được tài liệu vào hồ sơ trẻ với **loại tài liệu** quyết định mức nhạy cảm: Hồ sơ khám/đánh giá ngoài (S3), Tài liệu y tế khác (S3), Giấy đồng ý (S1 — chỉ chứa mục đích và chữ ký, không ghi thông tin sức khỏe), Hồ sơ học tập/giáo dục cũ (S2), Sản phẩm của trẻ (S2), Hành chính (S1). Không có loại cho giấy tờ tùy thân của người giám hộ.
- **FR-051**: Định dạng cho phép: PDF, JPEG, PNG, HEIC/HEIF (chuyển sang định dạng phổ biến khi lưu); kích thước tối đa 20 MB/tệp, 10 tệp/lần tải; nhận diện định dạng theo nội dung tệp; ảnh được xử lý lại để loại bỏ siêu dữ liệu (kể cả vị trí GPS); **quét mã độc bắt buộc** trước khi tệp được mở cho người khác (001/FR-031a); tệp chưa quét xong ở trạng thái "Đang kiểm tra".
- **FR-051a** *(mới 2026-12-03, lần 3 — FQ-5)*: Quét mã độc PHẢI: chạy qua **hàng đợi** với **giới hạn số job quét đồng thời** (cấu hình, mặc định 1); tệp mới nằm trong **vùng cách ly** của kho tệp cho tới khi quét xong; trạng thái `pending` (Đang kiểm tra) / `clean` / `infected` / `failed`; **chỉ `clean`** được đọc nội dung, tải xuống, xử lý ảnh hoặc nhập; lỗi hoặc quá thời gian quét → `failed` = "chưa xác nhận an toàn" (giữ cách ly, thử lại theo hàng đợi, người tải lên được báo); không có cấu hình nào bỏ qua bước quét ngoài `FakeScanner` cho test (cấm ở production). Cấu hình hạ tầng (RAM VM) chỉ thay đổi sau benchmark (RAM, CPU, thời gian quét, ảnh hưởng đến ứng dụng) và founder duyệt chi phí.
- **FR-052**: Tải/xem tệp PHẢI qua kiểm tra quyền tại thời điểm yêu cầu, liên kết có hạn ≤ 5 phút, không có liên kết công khai; tên lưu trữ ngẫu nhiên (001/FR-031). Tên tệp gốc hiển thị chỉ trong ứng dụng cho người có quyền.
- **FR-053**: Xóa tài liệu là **xóa mềm** có lý do (ẩn khỏi người dùng, giữ cho audit/khôi phục); xóa vĩnh viễn chỉ theo chính sách lưu trữ (014) hoặc runbook. Tài liệu là căn cứ của hồ sơ khám đã xác minh không xóa được khi hồ sơ còn hiệu lực.
- **FR-054**: Trên điện thoại, người dùng PHẢI chụp ảnh tài liệu trực tiếp từ camera và tải lên trong cùng luồng; ảnh không được lưu vào thư viện ảnh của máy bởi ứng dụng.
- **FR-055**: Tệp bị từ chối (sai định dạng, quá lớn, có mã độc) PHẢI có thông báo lỗi rõ ràng không chứa nội dung tệp; sự kiện mã độc được ghi nhật ký và cảnh báo người vận hành.

#### J. Nhập dữ liệu (MR FR-014, MR FR-102, PB-002-08)

- **FR-056**: Người có quyền PHẢI nhập được tệp **XLSX hoặc CSV** (UTF-8, UTF-8 BOM, Windows-1258/ANSI phổ biến; dấu phân cách `,` `;` tab) tối đa **5.000 dòng và 10 MB**/tệp. Đối tượng nhập được: trẻ (hồ sơ cơ bản), người giám hộ và quan hệ (luôn ở trạng thái chưa liên kết tài khoản, chưa xác minh), đoạn theo học hiện tại (chi nhánh, ngày bắt đầu, trạng thái), phân công (khớp người dùng theo email/tên đăng nhập trong tổ chức), và các trường văn bản điểm mạnh / sở thích / nhu cầu hỗ trợ (nguồn bắt buộc chọn cho cả cột). **Không** nhập: hồ sơ khám, kết quả chẩn đoán, đồng ý, liên kết phụ huynh, tệp. *(Founder quyết FQ-3, lần 3)*: cột S2 chỉ được áp vào trẻ có đồng ý M1 hiệu lực **tại lúc áp dụng** (kiểm tra lại trong job, FR-017b); với trẻ chưa có M1 (kể cả trẻ mới tạo từ lô), trường S2 bị **từ chối** — không âm thầm bỏ: xem trước đánh dấu rõ dòng và trường bị từ chối kèm lý do "Cần đồng ý M1" (dòng ở trạng thái Cảnh báo, phần S0–S1 vẫn nhập được); giá trị bị từ chối **không** được lưu trong staging, log hay báo cáo lỗi (chỉ lưu số dòng, cột, mã lý do); sau khi ghi đồng ý, người nhập nhập lại tệp (chế độ "bổ sung trường trống" cho hồ sơ đã có) và hệ thống không tạo mục trùng khi nhập lại hoặc chạy lại (so khớp trẻ + loại mục + nội dung đã chuẩn hóa).
- **FR-056a** *(mới 2026-12-03)*: Tệp nhập PHẢI qua kiểm tra an toàn trước khi đọc: nhận diện định dạng theo nội dung; chỉ nhận `.xlsx` và `.csv` (từ chối tệp có macro như `.xlsm`, `.xls`, `.xlsb`); quét mã độc như FR-051; giới hạn kích thước sau giải nén ≤ 50 MB; chỉ đọc trang tính người dùng chọn; ô công thức chỉ đọc giá trị đã lưu, không thực thi công thức hay liên kết ngoài, dòng có ô công thức ở trạng thái "Cảnh báo".
- **FR-057**: Hệ thống PHẢI cung cấp **mẫu tệp** tải về (có hướng dẫn tiếng Việt và dòng ví dụ đánh dấu GIẢ LẬP) và **ánh xạ cột**: tự gợi ý theo tên cột (kể cả tên phổ biến không dấu/viết tắt), cho chọn lại từng cột, bỏ qua cột, gộp "Họ" + "Tên" thành họ tên, tách một cột "Họ tên mẹ – SĐT" thành hai trường khi có mẫu rõ ràng; lưu và dùng lại **mẫu ánh xạ** theo tổ chức.
- **FR-058**: Trước khi nhập, hệ thống PHẢI hiển thị **xem trước** toàn bộ dòng với trạng thái: Hợp lệ / Cảnh báo (nhập được, ví dụ thiếu trường tùy chọn) / Lỗi (không nhập được) / Có thể trùng; mỗi dòng lỗi có số dòng trong tệp, cột, lý do bằng tiếng Việt và cách sửa. Tải được **báo cáo lỗi** (chỉ chứa số dòng, cột, lý do và giá trị của chính ô lỗi; chống chèn công thức theo 001/FR-039) để sửa và nhập lại. Với trường bị từ chối do thiếu căn cứ xử lý (FQ-3), báo cáo chỉ có số dòng, cột và mã lý do, **không** có giá trị.
- **FR-059**: Chống trùng khi nhập PHẢI kiểm tra (a) với hồ sơ đã có theo FR-005, (b) giữa các dòng trong cùng tệp, (c) người giám hộ theo số điện thoại/email. Với dòng "Có thể trùng", người dùng chọn: **Bỏ qua** (mặc định) / **Bổ sung vào hồ sơ đã có — chỉ điền trường đang trống** / **Tạo mới (xác nhận là trẻ khác)**. KHÔNG có lựa chọn ghi đè dữ liệu đã có và không có tự gộp.
- **FR-060**: Lô nhập PHẢI chạy dưới dạng tác vụ nền mang ngữ cảnh tổ chức tường minh (001/FR-034, Hiến chương VI), có trạng thái (Đang kiểm tra → Chờ xác nhận → Đang nhập → Hoàn tất / Hoàn tất một phần / Thất bại), **idempotent** (nhập lại cùng tệp hoặc chạy lại sau gián đoạn không tạo trùng; chạy lại chỉ xử lý dòng chưa hoàn tất), và tạo **báo cáo kết quả** (số dòng đã tạo, đã bổ sung, bỏ qua, lỗi; số trường bị từ chối do thiếu căn cứ xử lý và danh sách vị trí dòng/cột để nhập lại). Người dùng có thể rời màn hình và nhận thông báo trong ứng dụng khi xong.
- **FR-061**: Chỉ nhập được vào chi nhánh trong phạm vi của người nhập; dòng có chi nhánh ngoài phạm vi là Lỗi. Tệp nguồn PHẢI được xóa khỏi kho tệp sau tối đa **7 ngày** hoặc ngay khi người dùng hủy lô; báo cáo lỗi hết hạn sau 24 giờ.
- **FR-062**: Mỗi lô nhập PHẢI được ghi nhật ký (người nhập, thời điểm, số dòng theo trạng thái, mẫu ánh xạ đã dùng); mỗi hồ sơ được tạo/bổ sung từ lô ghi tham chiếu tới lô để truy vết và hoàn tác.
- **FR-063**: Trong vòng **48 giờ** sau khi nhập, người nhập hoặc Chủ TT PHẢI hoàn tác được toàn bộ lô: hồ sơ do lô tạo ra mà chưa có dữ liệu phát sinh thêm (đồng ý, hồ sơ khám, phân công mới, mốc…) bị loại bỏ; trường được bổ sung trở về trống; hồ sơ đã có dữ liệu phát sinh được liệt kê để xử lý tay.
- **FR-063b** *(mới 2026-12-08)*: Giới hạn 48 giờ và điều kiện hoàn tác PHẢI được kiểm ở **lớp nghiệp vụ và tầng dữ liệu** (service, job, hàm database), theo thời gian database, không chỉ ở route API: gọi trực tiếp service, job nền, yêu cầu đồng thời (chỉ một lần hoàn tác thành công), hết hạn trong lúc xử lý (kiểm lại trong transaction), hồ sơ đã sửa sau nhập hoặc đã phát sinh quan hệ với chức năng khác (giữ lại, liệt kê, không tự xóa công việc hợp lệ).

- **FR-063a** *(mới 2026-12-03)*: Trước khi xác nhận, người nhập PHẢI sửa được giá trị ô lỗi ngay trên màn hình xem trước (dòng sửa được kiểm tra lại) hoặc thay bằng tệp đã sửa trong cùng lô. Hủy lô ở trạng thái trước "Đang nhập" không tạo dữ liệu nào. Hủy khi "Đang nhập" dừng sau dòng đang xử lý; dòng đã nhập được giữ và hoàn tác được theo FR-063. Mỗi chi nhánh chỉ có tối đa một lô "Đang nhập" cùng lúc.

#### K. Xuất dữ liệu, lưu giữ và xóa (MR FR-014, Hiến chương XIII, MR FR-112)

- **FR-064**: Hệ thống KHÔNG ĐƯỢC có chức năng xóa cứng hồ sơ trẻ cho người dùng, trừ: hồ sơ tạo nhầm trong **7 ngày** đầu, chưa có đồng ý, hồ sơ khám, tài liệu hay dữ liệu từ feature khác — chỉ Chủ TT/quản lý chi nhánh, có lý do, xác thực lại, audit. Mọi trường hợp xóa khác (yêu cầu của người giám hộ, hết thời hạn lưu trữ) theo **runbook thủ công** có audit cho tới khi 014 có chức năng tự phục vụ; thời hạn lưu trữ theo NB-03/014.
- **FR-065**: Chủ TT (toàn tổ chức) và Quản lý chi nhánh (chi nhánh mình) PHẢI xuất được CSV/XLSX: danh sách trẻ (S0–S1), người giám hộ và quan hệ, lịch sử theo học, phân công, trạng thái đồng ý, hồ sơ phát triển/điểm mạnh/sở thích/nhu cầu hỗ trợ (S2). Nội dung S3 chỉ có trong bản xuất trọn bộ của từng trẻ (FR-066). Mỗi lần xuất yêu cầu xác thực lại, ghi nhật ký, tệp hết hạn sau 24 giờ, chỉ người yêu cầu tải được, chống chèn công thức (001/FR-031, FR-039).
- **FR-065a** *(mới 2026-12-08, D-39)*: Mọi loại xuất (danh sách, theo chi nhánh, bí danh hóa, trọn bộ một trẻ; và export liên quan của 001) PHẢI kiểm tra quyền ở **4 bước**: khi yêu cầu, khi job tạo tệp chạy, khi cấp liên kết tải, khi tải thật. Mỗi bản xuất lưu **dấu phạm vi** (người yêu cầu, chi nhánh/trẻ trong phạm vi, mức dữ liệu, căn cứ đồng ý); nếu ở bước sau quyền hoặc phạm vi hiện tại không còn bao trùm dấu đó (mất vai trò, đổi chi nhánh, trẻ ra khỏi phạm vi, rút đồng ý ảnh hưởng nội dung) → từ chối tải với thông báo "Quyền đã thay đổi — hãy tạo lại bản xuất", có audit; không cắt bớt tệp đã tạo.
- **FR-066**: Chủ TT hoặc quản lý chi nhánh của trẻ PHẢI xuất được **trọn bộ hồ sơ một trẻ** (dữ liệu có cấu trúc dạng JSON + bảng CSV + bản PDF tóm tắt dễ đọc + tệp gốc) để phục vụ yêu cầu truy cập dữ liệu của người giám hộ hoặc chuyển cơ sở; có lý do bắt buộc (chọn từ danh sách), xác thực lại, audit. Phần S3 chỉ có khi người xuất có quyền S3 (với Chủ TT/QL chi nhánh: qua mở có lý do FR-033a).
- **FR-067**: Hệ thống PHẢI có tùy chọn **xuất bí danh hóa** cho danh sách/thống kê: loại bỏ họ tên, tên gọi, mã học sinh, ngày sinh (thay bằng tuổi theo tháng), thông tin người giám hộ, địa chỉ, số điện thoại, ảnh, tên người phụ trách, **mọi trường văn bản tự do** và mọi nội dung S3; thay mỗi trẻ bằng mã ngẫu nhiên mới cho từng lần xuất; gộp nhóm có dưới 5 trẻ thành "khác" ở các cột phân loại. Tệp PHẢI ghi rõ "Dữ liệu bí danh hóa — vẫn là dữ liệu cá nhân, không phải ẩn danh" (D-25). Gọi là "ẩn danh" chỉ khi NB-03 xác nhận phương pháp.
- **FR-068**: Dữ liệu của 002 PHẢI được bổ sung vào khung xuất dữ liệu dùng chung của 001 (Hiến chương XIII) và có thể được 014 gọi cho chức năng xuất toàn bộ.

#### L. An toàn dữ liệu, môi trường và kiểm chứng (Hiến chương II, XI; D-21, D-25)

- **FR-069**: Hệ thống PHẢI có khóa nền tảng **"cho phép dữ liệu thật"**, mặc định **tắt** cho mọi tổ chức; chỉ founder bật (qua quy trình nền tảng, có audit) sau khi cổng FR-116 hoàn tất. Khi tắt: không tạo/nhập được hồ sơ trẻ vào tổ chức không được đánh dấu giả lập. Mọi hồ sơ trẻ trong tổ chức giả lập PHẢI hiển thị nhãn "GIẢ LẬP" trên màn hình, tệp xuất và PDF.
- **FR-070**: PHẢI có **bộ dữ liệu giả lập** cho tổ chức thử nghiệm 7 chi nhánh: ≥ 140 trẻ (15–25 trẻ/chi nhánh), độ tuổi 18 tháng – 12 tuổi; đủ tình huống: anh chị em dùng chung người giám hộ, nhiều người giám hộ, quan hệ "Hạn chế", trẻ chưa có đồng ý / đã rút một mục đích, hồ sơ khám đã/chưa xác minh/mâu thuẫn, trẻ đã chuyển chi nhánh, trẻ đã nghỉ và quay lại, trẻ chưa có người phụ trách; kèm **tệp nhập giả lập** mô phỏng ≥ 3 kiểu bảng tính khác nhau (tên cột khác, định dạng ngày khác, có lỗi và trùng cài sẵn). Tên cơ sở khám, giấy tờ, tệp đính kèm đều giả lập và đánh dấu. Bộ dữ liệu không dựa trên người thật.
- **FR-071**: PHẢI có **prototype tương tác** của các luồng chính (tạo trẻ, thẻ trẻ giáo viên, ghi nhận đồng ý, thêm hồ sơ khám, nhập Excel, dòng thời gian) để kiểm thử với nhân sự của 7 chi nhánh **chỉ bằng dữ liệu giả lập**, trước khi chốt plan UI. Mẫu bảng tính thật của chi nhánh chỉ được thu thập ở dạng **đã xóa dữ liệu, chỉ giữ tiêu đề cột và định dạng** (NB-01, Q-02).
- **FR-072**: Dữ liệu trẻ (họ tên, ngày sinh, nội dung hồ sơ, tên tệp) KHÔNG ĐƯỢC xuất hiện trong URL, log kỹ thuật, thông báo lỗi, thông báo đẩy, email, dịch vụ giám sát (001/FR-032, FR-032a). Thông báo ngoài ứng dụng chỉ chứa câu chung "Bạn có thông báo mới".
- **FR-073**: Bản nháp lưu trên thiết bị (offline) PHẢI chỉ chứa dữ liệu S0–S2 cần cho thao tác đang làm, không chứa S3 hay tệp, bị xóa khi đăng xuất, khi mất quyền với trẻ, hoặc sau 7 ngày không đồng bộ. *(Bổ sung 2026-12-08)* Nháp gắn với tài khoản: tài khoản khác đăng nhập cùng thiết bị không thấy và nháp cũ bị xóa; khi đồng bộ, máy chủ kiểm tra lại quyền và đồng ý; xung đột (bản ghi đổi sau khi lưu nháp) → không ghi đè, hiển thị để người dùng chọn. Hệ thống KHÔNG cam kết xóa từ xa nháp trên thiết bị đang mất mạng; giới hạn và biện pháp giảm thiểu ghi ở plan.

#### M. Nhật ký kiểm toán và truy vết truy cập (MR FR-114, Hiến chương IX, PB-002-11)

- **FR-074**: 002 PHẢI ghi nhật ký append-only (dùng hạ tầng 001/FR-026–FR-029) cho: tạo/sửa/đổi trạng thái/gộp/xóa trẻ; tạo/sửa/kết thúc quan hệ giám hộ, chuyển "Hạn chế"; liên kết/xác minh/từ chối/thu hồi tài khoản phụ huynh; ghi nhận/rút đồng ý; phân công/kết thúc phân công; tạo/xác minh/đính chính/thay thế hồ sơ khám; **mỗi lần xem nội dung S3**; **mỗi lần xem/tải tệp**; tạo/xóa tài liệu; lô nhập (tạo, xác nhận, hoàn tác); mọi lần xuất; đề nghị/chấp nhận/hủy chuyển chi nhánh; truy cập bị từ chối; **mở nội dung S3 có lý do** (lý do, ghi chú); xác minh/đưa về chưa xác minh quan hệ giám hộ; tạo/giao/đổi trạng thái/đóng yêu cầu dữ liệu (FR-018a); mở khóa phương thức xác minh V2 (FR-027b); *(bổ sung 2026-12-08)* xóa dữ liệu theo quy trình được phép (`ops.manual_erasure`, FR-064) và tách hồ sơ đã gộp (`ops.manual_split`, FR-006) — chỉ định danh, phạm vi, lý do, người duyệt; không nội dung cá nhân; audit nghiệp vụ được giữ khi dữ liệu cá nhân bị xóa/hạn chế.
- **FR-075**: Việc **xem** phần S1–S2 của hồ sơ PHẢI được ghi ở mức gộp: tối đa một sự kiện cho mỗi (người dùng, trẻ, phần hồ sơ) trong 15 phút, để truy vết mà không làm nhiễu nhật ký. Xem S3 và tải tệp luôn ghi từng lần.
- **FR-076**: Nhật ký KHÔNG ĐƯỢC chứa nội dung hồ sơ trẻ (kết quả khám, mô tả phát triển, tên tệp, họ tên trẻ); chỉ chứa định danh nội bộ, loại hành động, phần hồ sơ, chi nhánh **tại thời điểm** sự kiện, kết quả, lý do (001/FR-029).
- **FR-077**: Chủ TT (toàn tổ chức) và Quản lý chi nhánh (trẻ thuộc chi nhánh mình tại thời điểm sự kiện) PHẢI xem được **"Lịch sử truy cập" theo từng trẻ** và lọc nhật ký tổ chức theo trẻ.

#### N. Chuyển chi nhánh (MR FR-002, PB-002-10)

- **FR-078**: Quản lý chi nhánh nguồn PHẢI tạo được **đề nghị chuyển** (chi nhánh đích đang hoạt động, ngày hiệu lực, lý do); Quản lý chi nhánh đích hoặc Chủ TT chấp nhận/từ chối; đề nghị hết hạn sau 14 ngày nếu không xử lý. Chủ TT có thể chuyển trực tiếp. Người quản lý cả hai chi nhánh được chuyển trực tiếp.
- **FR-078a** *(mới 2026-12-08, D-38)*: Mỗi chi nhánh PHẢI có **mã chi nhánh** duy nhất trong tổ chức (không phân biệt hoa thường), hệ thống tự sinh mặc định `CN` + 3 chữ số tăng dần (CN001…), người có quyền quản lý chi nhánh sửa được; định dạng 2–20 ký tự chữ, số, gạch ngang; kiểm tra trùng; audit khi đổi (mã cũ → mã mới). Mã không là khóa chính và không dùng trong quan hệ dữ liệu; đổi mã không ảnh hưởng dữ liệu liên quan. Migration cấp mã cho chi nhánh hiện có theo thứ tự tạo. Màn hình chuyển chi nhánh hiển thị **mã + tên**; danh sách/lọc chi nhánh tìm được theo mã; nhập Excel chấp nhận mã hoặc tên chi nhánh; xuất danh sách có cột mã chi nhánh.
- **FR-079**: Khi chuyển có hiệu lực: đoạn theo học cũ đóng, đoạn mới mở; phân công ở chi nhánh cũ kết thúc trừ người được chọn giữ lại và có vai trò ở chi nhánh đích; toàn bộ dữ liệu (hồ sơ, giám hộ, đồng ý, hồ sơ khám, tài liệu, dòng thời gian) đi theo trẻ; quan hệ giám hộ đã xác minh được giữ; hệ thống nhắc cấp vai trò Phụ huynh ở chi nhánh đích cho tài khoản liên kết (001/FR-008a). Nhật ký cũ giữ chi nhánh tại thời điểm sự kiện.
- **FR-080**: Lịch sử chuyển (từ, đến, ngày hiệu lực, người đề nghị, người chấp nhận, lý do) PHẢI xem được trên hồ sơ trẻ và có sự kiện dòng thời gian.

#### O. Trải nghiệm người dùng (Hiến chương V, MR mục 5)

- **FR-081**: Mọi màn hình của 002 PHẢI dùng được trên điện thoại từ 360 px (mobile-first) và máy tính; vùng chạm ≥ 48×48 px; có trạng thái đang tải, rỗng (kèm hành động gợi ý), lỗi (kèm cách khắc phục), offline (001/FR-036, FR-037).
- **FR-081a** *(mới 2026-12-03, lần 3 — UX founder)*: Giao diện 002 PHẢI: (a) **không** xếp hạng, so sánh hay chấm điểm trẻ hoặc giáo viên dựa trên dữ liệu tiến bộ/hồ sơ (không bảng xếp hạng, không sắp xếp theo "tiến bộ"); (b) **không bắt nhập lại** thông tin đã có trong hệ thống (gợi ý dùng lại người giám hộ, điền sẵn từ hồ sơ, nhập Excel); (c) dùng tiếng Việt tự nhiên, **không** hiển thị thuật ngữ kỹ thuật hay mã nội bộ (S0–S3, M1–M5, N1–N6, `pending`, mã lỗi) — chỉ dùng nhãn tiếng Việt dễ hiểu (ví dụ "Đồng ý lưu hồ sơ giáo dục", "Đang kiểm tra an toàn tệp").
- **FR-082** *(sửa 2026-12-03)*: Tạo trẻ PHẢI là luồng tối đa **3 bước** (Thông tin trẻ → Người giám hộ → Xem lại). Bắt buộc đúng **4 trường** của trẻ (FR-001). Bước người giám hộ bỏ qua được ("Bổ sung sau"); nếu nhập thì bắt buộc 3 trường (họ tên, số điện thoại, loại quan hệ). Mọi phần khác bổ sung sau, mỗi màn hình nhập không quá 7 trường.
- **FR-082a** *(mới 2026-12-03)*: Luồng tạo PHẢI có **lưu nháp** (tự lưu mỗi khi rời trường và nút "Lưu nháp"). Nháp chưa phải hồ sơ: chỉ người tạo thấy trong "Hồ sơ nháp của tôi", không cấp mã học sinh, tự xóa sau 7 ngày không sửa. Kiểm tra trùng chạy khi lưu chính thức.
- **FR-083**: **Thẻ trẻ** cho giáo viên PHẢI hiển thị trên một màn hình điện thoại (không cần cuộn với ≤ 3 lưu ý an toàn): ảnh hoặc chữ viết tắt, tên + tuổi, lưu ý an toàn, 3 sở thích và 3 điểm mạnh nổi bật, nhu cầu hỗ trợ đang áp dụng, **cách hỗ trợ đã được ghi nhận hữu ích** (tối đa 3, lần 3), **giáo viên và chuyên gia đang phụ trách**, khuyến nghị đã được Chuyên gia phụ trách chia sẻ với giáo viên (FR-033c; rút gọn, chạm để xem đủ — không bao giờ hiển thị kết quả, mã phân loại hay khuyến nghị chưa chia sẻ); và nút "Thêm ghi nhận nhanh" (sở thích/điểm mạnh/mốc).
- **FR-083a** *(mới 2026-12-03)*: Trang chi tiết trẻ PHẢI có 7 tab: **Tổng quan** (thẻ trẻ, trạng thái đầy đủ, cảnh báo); **Người giám hộ** (quan hệ, xác minh, liên kết, đồng ý — S1); **Hồ sơ khám** (S3 theo FR-033); **Đánh giá phát triển** (9 lĩnh vực, đánh giá giáo dục đã có, chỗ cho đánh giá đầu vào của 004); **Điểm mạnh và nhu cầu hỗ trợ** (điểm mạnh, sở thích, động lực, nhu cầu hỗ trợ, lưu ý an toàn, cách hỗ trợ hữu ích, hoạt động/phương pháp đã áp dụng, yếu tố môi trường, mong muốn gia đình); **Lịch sử** (theo học, phân công, chuyển chi nhánh, dòng thời gian, lịch sử cập nhật; lịch sử truy cập cho Chủ TT/QL); **Tài liệu**. Tab và mục không có quyền bị ẩn hoàn toàn. Mỗi tab mở ở dạng tóm tắt; chi tiết mở khi chạm.
- **FR-083b** *(mới 2026-12-03, lần 3 — UX founder)*: **Góc nhìn chuyên gia** — khi vai trò đang chọn là Chuyên gia được phân công, tab **Tổng quan** (FR-083a, không thêm tab) PHẢI gom trong một màn hình tổng hợp, mỗi phần mở rộng khi chạm: hồ sơ phát triển 9 lĩnh vực; kết quả đánh giá giáo dục đã có; hồ sơ khám (theo FR-033 — siêu dữ liệu, nội dung khi có quyền); điểm mạnh và nhu cầu hỗ trợ; mong muốn gia đình; lịch sử hoạt động và phương pháp đã áp dụng. Dữ liệu lấy từ cùng contract `getPlanningProfile` để 004 dùng khi xây IEP (không nhập lại). Không thêm quyền mới.
- **FR-084**: Giao diện PHẢI luôn hiển thị **trạng thái** (Chưa xác minh / Đã xác minh / Đã thay thế; Chờ xác minh / Đã xác minh / Đã thu hồi) và **nguồn** (6 loại FR-042) bằng huy hiệu có chữ, không chỉ bằng màu (docs/ux U5, U6).
- **FR-085**: Thao tác có hậu quả (kết thúc phân công, thu hồi liên kết, rút đồng ý, chuyển "Hạn chế", gộp, xóa, hoàn tác lô nhập, chuyển chi nhánh) PHẢI có bước xác nhận nêu rõ hậu quả.
- **FR-086**: Màn hình ghi nhận ở mọi feature sau có tham chiếu trẻ PHẢI dùng được thành phần nhận diện trẻ chuẩn của 002 (ảnh/chữ viết tắt + tên + tuổi) để chống nhầm trẻ (docs/ux U7).
- **FR-086a** *(mới 2026-12-08)*: Mọi điều kiện thời hạn của 002 và phần 001 liên quan (phiên, khôi phục MFA, hết hạn đồng ý, lưu giữ tệp nhập, hết hạn export, dọn tệp, hết hạn đề nghị chuyển, lịch job, hết hạn nháp, hạn yêu cầu dữ liệu) PHẢI có **một nguồn thời gian xác định cho từng luồng**: điều kiện được ghi và kiểm tại database dùng thời gian database; lưu trữ UTC, hiển thị theo múi giờ của tổ chức (mặc định Asia/Ho_Chi_Minh). Có test tại thời điểm sát hạn, lệch đồng hồ app–database và job chạy chậm. Không refactor nơi không có vấn đề thực tế.

### Ma trận quyền 002 (mặc định)

Vai trò lấy từ 001 (`owner`, `branch_manager`, `specialist`, `teacher`, `parent`, `admin_staff`; QT SaaS ở ngữ cảnh nền tảng). "PC" = được phân công trẻ (FR-021); "CN" = chi nhánh trong phạm vi vai trò đang chọn; "LK" = liên kết giám hộ đã xác minh (FR-026).

| Hành động / phần hồ sơ | QT SaaS | Chủ TT | QL chi nhánh | Chuyên gia | Giáo viên | Hành chính | Phụ huynh |
|---|---|---|---|---|---|---|---|
| Xem S0 (tối thiểu) | — | toàn TC | CN | PC; trẻ CN được cấp (chỉ S0) | PC | CN | LK (trang "Con của tôi") |
| Xem S1 (hành chính) | — | ✔ | CN | PC | PC: chỉ tên người giám hộ liên hệ chính + cảnh báo "Hạn chế" | CN | — |
| Tạo/sửa hồ sơ cơ bản, người giám hộ, trạng thái | — | ✔ | CN | — | — | CN (trừ "Đã nghỉ", gộp) | — |
| Ghi nhận/rút đồng ý (chỉ từ quan hệ đã xác minh, FR-016) | — | ✔ | CN | — | — | CN | — (009/014) |
| Ghi nhận yêu cầu dữ liệu (FR-018a) | — | ✔ | CN | — | — | CN (ghi nhận, không đóng) | — (014) |
| Xử lý, đóng yêu cầu dữ liệu | — | ✔ | CN | — | — | — | — |
| Phân công người phụ trách | — | ✔ | CN | — | — | — | — |
| Liên kết tài khoản phụ huynh | — | ✔ | CN | — | — | CN (chỉ tạo "Chờ xác minh") | — |
| Xác minh quan hệ giám hộ và liên kết phụ huynh (V1; V2 khóa) | — | ✔ | CN | — | — | — | — |
| Xem S2 (giáo dục, trừ S2-GĐ) | — | ✔ | CN | PC | PC (FR-025a) | — | — |
| Xem S2-GĐ (nhạy cảm gia đình, FR-025a) | — | ✔ | CN | PC | — | — | — |
| Đánh dấu mong muốn gia đình "chia sẻ với giáo viên" | — | ✔ | CN | PC (Chuyên gia phụ trách) | — | — | — |
| Sửa hồ sơ phát triển (mô tả lĩnh vực, mong muốn gia đình) | — | — | — | PC (Chuyên gia phụ trách) | — | — | — |
| Thêm sở thích/điểm mạnh/động lực/cách hỗ trợ hữu ích/mốc | — | — | — | PC | PC | — | — |
| Xem siêu dữ liệu S3 | — | ✔ | CN | PC | — | — | — |
| Xem nội dung S3 (hồ sơ khám, tài liệu y tế) | — | mở có lý do (FR-033a) | CN: mở có lý do (FR-033a) | Chuyên gia phụ trách; Chuyên gia tư vấn: mở có lý do (FQ-2) | — | — | — |
| Xem khuyến nghị đã chia sẻ (FR-033c) | — | ✔ | CN | PC | PC | — | — |
| Chia sẻ/sửa/thu hồi khuyến nghị với giáo viên | — | — | — | Chuyên gia phụ trách | — | — | — |
| Đánh dấu "lưu ý an toàn thiết yếu" (FR-018c) | — | ✔ | CN | Chuyên gia phụ trách | — | — | — |
| Rà soát lưu ý sau rút đồng ý: xác nhận căn cứ / ẩn (FR-018c) | — | ✔ | CN | — | — | — | — |
| Tạo hồ sơ khám, tải tài liệu y tế | — | ✔ | CN | PC | — | — | — |
| Xác minh hồ sơ khám | — | ✔ (qua mở có lý do) | — | Chuyên gia phụ trách; Chuyên gia tư vấn qua mở có lý do | — | — | — |
| Nhập dữ liệu (import) | — | ✔ | CN | — | — | CN (chỉ S0–S1) | — |
| Xuất danh sách CSV/XLSX, bí danh hóa | — | toàn TC | CN | — | — | — | — |
| Xuất trọn bộ một trẻ | — | ✔ | CN | — | — | — | — |
| Đề nghị/chấp nhận chuyển chi nhánh | — | chuyển trực tiếp | CN nguồn đề nghị / CN đích chấp nhận | — | — | — | — |
| Gộp hồ sơ trùng | — | ✔ | khi có quyền với cả hai | — | — | — | — |
| Xem "Lịch sử truy cập" theo trẻ | sự kiện nền tảng | ✔ | CN | — | — | — | — |

Ghi chú:
- "Mở có lý do" chỉ dùng được ở ô đã ghi "mở có lý do" (người đã có grant với trẻ đó); lý do không tạo quyền ở ô "—" (FR-033a, FQ-2).
- Quản trị viên SaaS không có quyền nào với dữ liệu trẻ (001/FR-025); quyền hỗ trợ có thời hạn thuộc D-06/013.
- "PC" của Chuyên gia ở các dòng S3 được tách theo vai trò chăm sóc (Chuyên gia phụ trách / Chuyên gia tư vấn) theo FR-033 (FQ-2).
- Chuyên gia có phạm vi toàn tổ chức vẫn chỉ xem S2/S3 của trẻ **được phân công**; phạm vi chi nhánh chỉ mở S0 để phối hợp (thận trọng hơn ghi chú "CN được cấp" ở ma trận R0 của 001 — theo nguyên tắc quyền tối thiểu; plan 002 cập nhật ma trận chung).
- Hành chính/Kế toán chỉ thấy "trường hành chính" (S0–S1), đúng với ma trận R0 của 001.
- Người giữ nhiều vai trò chỉ có quyền của vai trò đang chọn (001/FR-007).
- Mọi ô của ma trận được thực thi ở tầng nghiệp vụ và tầng dữ liệu (FR-033b); giao diện chỉ phản ánh quyền.

### Key Entities *(include if feature involves data)*

Mọi thực thể dưới đây (trừ danh mục DevelopmentDomain và ConsentPurpose) thuộc **một tổ chức** (tenant), được bảo vệ hai lớp (ứng dụng + tầng lưu trữ) theo 001; ranh giới module chốt ở plan.

- **Student (Trẻ)**: hồ sơ duy nhất trong tổ chức; họ tên, tên thường gọi, ngày sinh + độ chính xác, giới tính, ngôn ngữ ở nhà, mã học sinh, chi nhánh hiện tại, trạng thái theo học, ảnh (tham chiếu tệp), cờ giả lập, tham chiếu "đã gộp vào", lô nhập tạo ra (nếu có).
- **Enrollment (Đoạn theo học)**: trẻ × chi nhánh × khoảng thời gian × trạng thái × lý do kết thúc; nhãn nhóm/lớp (văn bản, cho tới 011).
- **BranchTransfer (Chuyển chi nhánh)**: trẻ, chi nhánh nguồn/đích, ngày hiệu lực, lý do, người đề nghị/chấp nhận, trạng thái (chờ / đã chấp nhận / từ chối / hết hạn / hủy).
- **Guardian (Người giám hộ)**: người liên hệ trong tổ chức; họ tên, điện thoại, email, địa chỉ, ghi chú liên lạc; có thể liên kết nhiều trẻ.
- **GuardianRelationship (Quan hệ giám hộ)**: người giám hộ × trẻ; loại quan hệ, có thẩm quyền đồng ý, được liên hệ, liên hệ chính, trạng thái (Hiệu lực / Hạn chế / Đã kết thúc), thời hạn, trạng thái xác minh (Chưa xác minh / Đã xác minh), người xác minh, phương thức (V1/V2), loại bằng chứng, lô nhập (nếu có).
- **GuardianAccountLink (Liên kết tài khoản phụ huynh)**: quan hệ giám hộ × tư cách thành viên có vai trò Phụ huynh (001); trạng thái (Chờ xác minh / Đã xác minh / Bị từ chối / Đã thu hồi), người xác minh, phương thức, loại bằng chứng (không lưu số/bản sao), thời điểm, lý do thu hồi. Là nguồn quyền theo trẻ cho Phụ huynh.
- **ConsentPurpose (Mục đích xử lý)**: danh mục có phiên bản (M1–M5…), nội dung văn bản theo phiên bản.
- **ConsentRecord (Bản ghi đồng ý)**: trẻ, người giám hộ có thẩm quyền, từng mục đích → đồng ý / không đồng ý / rút, phiên bản văn bản, hình thức, ngày, người ghi nhận, bản chụp (tham chiếu tài liệu loại Giấy đồng ý, S1). Bất biến; trạng thái hiệu lực của mỗi mục đích được tính từ chuỗi bản ghi.
- **StudentAssignment (Phân công)**: trẻ × tư cách thành viên × vai trò chăm sóc × khoảng thời gian × người phân công. Là nguồn quyền theo trẻ cho Giáo viên/Chuyên gia.
- **ExternalAssessmentRecord (Hồ sơ khám/đánh giá ngoài)**: trẻ, loại, cơ sở, ngày khám, kết quả nguyên văn, khuyến nghị, tên công cụ (nếu có), mã phân loại (nếu tài liệu ghi), nhận xét của chuyên gia trung tâm (riêng), trạng thái xác minh, người xác minh, quan hệ đính chính/thay thế, tài liệu căn cứ.
- **DevelopmentProfile (Hồ sơ phát triển)** + **DevelopmentProfileRevision (Phiên bản)**: 9 lĩnh vực (mã ổn định) × mô tả/điểm làm tốt/khó khăn/nguồn/ngày; mỗi lần lưu là một phiên bản.
- **StrengthItem, InterestItem, SupportNeedItem, EnvironmentFactor, FamilyPriority (Điểm mạnh, Sở thích, Nhu cầu hỗ trợ/lưu ý an toàn, Yếu tố môi trường, Mong muốn gia đình)**: mục có cấu trúc, nguồn, trạng thái (đang áp dụng / kết thúc), lịch sử.
- **MotivatorItem, AppliedApproachItem, HelpfulSupportItem (Động lực, Hoạt động/phương pháp đã áp dụng, Cách hỗ trợ hữu ích)**: mục có cấu trúc, nguồn, trạng thái, lịch sử (FR-039a, FR-040a, FR-040b).
- **PriorEducationalAssessment (Kết quả đánh giá giáo dục đã có)**: trẻ, đơn vị/người đánh giá, ngày, tên công cụ (nếu có), tóm tắt/nguyên văn, nguồn, tài liệu căn cứ, quan hệ đính chính (FR-038a).
- **SourceCategory (Danh mục nguồn)**: N1–N6, mã ổn định toàn hệ thống; N6 khóa (FR-042).
- **DataSubjectRequest (Yêu cầu dữ liệu)**: trẻ, người yêu cầu (quan hệ giám hộ), loại, kênh, ngày nhận, hạn, người xử lý, trạng thái, kết quả, bước runbook (FR-018a).
- **SensitiveAccessJustification (Lần mở S3 có lý do)**: người dùng, trẻ, lý do (danh mục), ghi chú, thời điểm bắt đầu, hạn 30 phút, mã yêu cầu dữ liệu nếu có (FR-033a).
- **SharedRecommendation (Khuyến nghị chia sẻ với giáo viên)**: trẻ, câu chữ đã biên tập, liên kết hồ sơ khám nguồn + phiên bản gốc + mã băm khuyến nghị gốc, người xác nhận và chia sẻ, thời điểm, trạng thái thu hồi, lịch sử sửa (FR-033c, FQ-7).
- **StudentProfileDraft (Hồ sơ nháp)**: người tạo, dữ liệu nháp S0–S1, hạn 7 ngày (FR-082a).
- **DevelopmentDomain (Lĩnh vực phát triển)**: danh mục mã ổn định toàn hệ thống (không chứa dữ liệu cá nhân) để 003/004/007 ánh xạ.
- **TimelineEvent (Sự kiện dòng thời gian)**: trẻ, loại sự kiện (danh mục đăng ký theo feature), ngày xảy ra, ngày ghi, mức nhạy cảm, nguồn, người ghi, tóm tắt an toàn, tham chiếu đối tượng gốc (feature + định danh).
- **StudentDocument (Tài liệu của trẻ)**: trẻ, loại tài liệu (→ mức nhạy cảm), tham chiếu tệp ở kho tệp 001, trạng thái quét mã độc, người tải, xóa mềm.
- **ImportBatch (Lô nhập)** + **ImportRow (Dòng nhập)** + **ImportMappingTemplate (Mẫu ánh xạ)**: tệp nguồn (hết hạn 7 ngày), ánh xạ, trạng thái lô, kết quả từng dòng (trạng thái, lỗi, quyết định trùng, đối tượng tạo/bổ sung), khóa chống trùng của lô.
- **AccessGrant view (Nguồn quyền theo trẻ)**: không phải bảng riêng bắt buộc — là kết quả hợp của StudentAssignment, GuardianAccountLink và phạm vi chi nhánh, cung cấp cho cơ chế quyền theo đối tượng của 001 (`SubjectAccessGrant`).

### Điểm mở rộng cho các feature sau (002 KHÔNG triển khai)

Mục tiêu: thiết kế dữ liệu 002 để feature sau **thêm** chứ không **sửa**. Mỗi điểm dưới đây chỉ là contract/khóa tham chiếu; 002 không tạo bảng hay màn hình cho chúng (Hiến chương XII).

| Feature | Dùng gì từ 002 | Điểm mở rộng 002 cung cấp | 002 KHÔNG làm |
|---|---|---|---|
| **003** Thư viện mục tiêu | Danh mục DevelopmentDomain (mã ổn định) | 003 ánh xạ SkillDomain ↔ DevelopmentDomain; sở thích có "nhóm" để 003/010 gợi ý hoạt động phù hợp | Phân loại kỹ năng, thư viện, mức kỹ năng |
| **004** IEP & đánh giá đầu vào | Hồ sơ phát triển, điểm mạnh, sở thích, nhu cầu hỗ trợ, mong muốn gia đình, khuyến nghị **đã xác minh** từ hồ sơ khám; người phụ trách (người soạn/duyệt) | Interface đọc "hồ sơ trẻ cho lập kế hoạch" theo quyền; loại sự kiện dòng thời gian `assessment.*`, `plan.*` do 004 đăng ký; đánh giá đầu vào của trung tâm (MR FR-030) là thực thể của 004, tham chiếu Student, hiển thị ở chỗ dành sẵn trong tab "Đánh giá phát triển"; 002 chỉ lưu kết quả đánh giá giáo dục đã có (FR-038a) | Đánh giá giáo dục đầu vào, mức hỗ trợ (D-18), mục tiêu, IEP |
| **005** Buổi học | Danh sách trẻ được phân công của giáo viên, thẻ trẻ (lưu ý an toàn, sở thích), thành phần nhận diện trẻ (FR-086) | Interface "trẻ tôi phụ trách" + thay đổi phân công (để thu hồi nháp offline); loại sự kiện `session.*` | Lịch, buổi học, quan sát |
| **006** Giọng nói (AI) | Mã/nhãn trẻ không định danh, danh sách trẻ được phân công, trạng thái đồng ý **M5** | Interface trả **nhãn bí danh** của trẻ cho xử lý AI (không tên, không ngày sinh, không S3); kiểm tra M5 trước khi gửi dữ liệu; nguồn "AI đề xuất" đã có trong danh mục nhưng khóa | Bất kỳ xử lý AI nào |
| **007** Tiến bộ | Lĩnh vực phát triển, khung dòng thời gian, đoạn theo học (để biết khoảng thời gian trẻ ở chi nhánh nào) | Loại sự kiện `progress.*`; truy vấn dòng thời gian theo khoảng thời gian/lĩnh vực | Tính toán, biểu đồ tiến bộ |
| **010** Đề xuất chuyên môn (AI) | Hồ sơ phát triển, sở thích, nhu cầu hỗ trợ, chỉ dữ liệu **đã xác minh**, có nhãn nguồn; trạng thái đồng ý M5 | Interface "góc nhìn tối thiểu cho AI" (chỉ trường được phép, đã bí danh hóa, kèm nguồn và ngày); nguồn "AI đề xuất" cho mục do AI đề xuất **sau khi** con người duyệt | Phân tích, đề xuất, cảnh báo |
| 008, 009, 014 (liên quan) | Quan hệ giám hộ (người nhận báo cáo, loại trừ "Hạn chế"), liên kết đã xác minh, đồng ý M4, xuất trọn bộ một trẻ | Interface "người giám hộ được nhận thông tin"; trạng thái đồng ý theo mục đích; hàm xuất trọn bộ; danh sách "chờ xử lý theo yêu cầu rút đồng ý" | Báo cáo, cổng phụ huynh, rút đồng ý tự phục vụ, chính sách lưu trữ |

### Data Contracts (mức khái niệm)

Chi tiết kỹ thuật chốt trong `contracts/` khi chạy `/speckit-plan`. Contract công khai qua interface của module (Hiến chương VIII).

| Contract | Đầu vào | Đầu ra | Quy tắc |
|---|---|---|---|
| Quyền theo trẻ (đăng ký vào cơ chế quyền theo đối tượng của 001) | ngữ cảnh tenant, trẻ, hành động, phần hồ sơ (S0–S3) | cho phép / từ chối | Mặc định từ chối; dựa trên phân công, liên kết đã xác minh, phạm vi chi nhánh, trạng thái trẻ |
| Trẻ tôi phụ trách | ngữ cảnh tenant | danh sách trẻ (S0) + vai trò chăm sóc | Chỉ phân công đang hiệu lực |
| Hồ sơ trẻ cho lập kế hoạch | trẻ | S2 + tóm tắt S3 đã xác minh (nếu có quyền) kèm nguồn, ngày | Không trả dữ liệu chưa xác minh như chính thức |
| Trạng thái đồng ý | trẻ, mục đích | hiệu lực / không / đã rút + phiên bản | Feature sau PHẢI gọi trước khi xử lý dữ liệu theo mục đích đó |
| Nhãn bí danh cho AI | trẻ | nhãn ngẫu nhiên ổn định trong tổ chức | Không suy ngược ra danh tính bên ngoài hệ thống |
| Ghi sự kiện dòng thời gian | loại (đã đăng ký), trẻ, ngày xảy ra, mức nhạy cảm, nguồn, tóm tắt an toàn, tham chiếu | xác nhận | Append-only; tóm tắt không chứa S3 |
| Người giám hộ được nhận thông tin | trẻ | danh sách quan hệ **đã xác minh**, "Hiệu lực", được liên hệ, không "Hạn chế" (FR-013a) | Dùng bởi 008/009 |
| Xuất dữ liệu 002 | phạm vi, loại xuất, chế độ (đầy đủ / bí danh hóa) | tệp qua khung xuất 001 | Xác thực lại, audit, 24 giờ |

### Đánh giá dữ liệu cá nhân (sơ bộ — hoàn thiện trong plan, Hiến chương II)

| Dữ liệu | Mục đích | Ai truy cập | Lưu ở | Thời hạn (giả định, chốt ở 014/NB-03) | Rời hệ thống? |
|---|---|---|---|---|---|
| Định danh trẻ, ngày sinh, ảnh | Quản lý hồ sơ, chống nhầm trẻ | Theo ma trận (S0–S1) | DB + kho tệp (ảnh) | Thời gian theo học + thời hạn lưu trữ sau khi nghỉ | Chỉ khi xuất theo quyền |
| Người giám hộ, liên hệ | Liên lạc, đồng ý | QL, Hành chính, Chủ TT | DB | Như trên | Không |
| Bản ghi đồng ý + bản chụp | Bằng chứng ghi nhận đồng ý (giá trị pháp lý chờ NB-03) | QL, Chủ TT | DB + kho tệp | ≥ thời hạn xử lý dữ liệu + thời hạn pháp lý | Không |
| Hồ sơ khám, tài liệu y tế (dữ liệu sức khỏe — nhạy cảm) | Hỗ trợ giáo dục phù hợp | Chuyên gia phụ trách; Chuyên gia tư vấn, Chủ TT/QL qua mở có lý do; Giáo viên chỉ khuyến nghị đã chia sẻ (FR-033, FR-033c) | DB + kho tệp (mã hóa) | Như trên | Không (không gửi AI trong 002) |
| Hồ sơ phát triển, sở thích, nhu cầu hỗ trợ | Cá nhân hóa giáo dục | Người phụ trách, QL | DB | Như trên | Không trong 002; 006/010 chỉ nhận bản bí danh hóa khi có M5 |
| Tệp nhập nguồn | Onboarding | Người nhập | Kho tệp | ≤ 7 ngày | Không |
| Nhật ký truy cập | Truy vết | Chủ TT, QL (phạm vi) | DB | ≥ 2 năm (001) | Không |

### Test Cases (tối thiểu, chi tiết hóa ở `/speckit-tasks`)

| Mã | Loại | Kịch bản | Kỳ vọng |
|---|---|---|---|
| TC-01 | Permission | Giáo viên đọc/sửa trẻ không được phân công (cùng CN, khác CN, khác tổ chức) qua mọi kênh: màn hình, tìm kiếm, dòng thời gian, tệp, xuất | "Không tìm thấy", có audit |
| TC-02 | Permission | Kết thúc phân công / thu hồi vai trò / vô hiệu hóa thành viên / chuyển chi nhánh / trẻ "Đã nghỉ" | Mất quyền ở thao tác kế tiếp |
| TC-03 | Permission | Phụ huynh có liên kết "Chờ xác minh", "Bị từ chối", "Đã thu hồi", quan hệ "Hạn chế"; vai trò Phụ huynh không bao gồm CN của trẻ | Không thấy dữ liệu trẻ |
| TC-04 | Permission | Người xác minh tự xác minh liên kết của mình; người tạo hồ sơ khám tự xác minh khi bật "người thứ hai" | Bị từ chối |
| TC-05 | Permission | Ma trận quyền 002 đủ ô × mức S0–S3 | Đúng ma trận |
| TC-06 | Tenant | Ngữ cảnh tổ chức thiếu/sai/giả mạo với mọi thao tác 002, kể cả tác vụ nhập nền | Từ chối (fail-closed) |
| TC-07 | Consent | Thiếu M1/M2/M3; rút M2; hai người giám hộ khác ý kiến | Chặn đúng FR-017/FR-018/FR-020 ở tầng nghiệp vụ |
| TC-08 | Integrity | Sửa hồ sơ khám đã xác minh; đính chính; thay thế | Chỉ qua đính chính/hồ sơ mới; lịch sử đủ |
| TC-09 | Safety | Không có đường nào tạo hoặc sửa kết quả chẩn đoán ngoài nhập nguyên văn của người dùng | Đạt |
| TC-10 | Import | Tệp giả lập 3 định dạng, lỗi cài sẵn, trùng trong tệp và với hồ sơ có sẵn, nhập lại cùng tệp, gián đoạn giữa chừng, hoàn tác lô | Báo lỗi đúng dòng; 0 hồ sơ trùng; idempotent; hoàn tác đúng FR-063 |
| TC-11 | Import | Dòng có chi nhánh ngoài phạm vi; cột chẩn đoán; tổ chức chưa bật dữ liệu thật | Lỗi / bỏ qua / từ chối |
| TC-12 | Files | Tệp giả mạo đuôi, quá lớn, chứa mã độc mẫu kiểm thử, ảnh có GPS; liên kết tải quá 5 phút | Từ chối / loại siêu dữ liệu / hết hạn |
| TC-13 | Export | Xuất bởi QL CN1; bản bí danh hóa; xuất trọn bộ một trẻ không có quyền S3; ô bắt đầu bằng `=` | Đúng phạm vi; 0 định danh trực tiếp và 0 văn bản tự do trong bản bí danh hóa; không có S3; vô hiệu công thức |
| TC-14 | Audit | Mỗi hành động FR-074; xem S1–S2 lặp lại trong 15 phút; xem S3 lặp lại | Đủ sự kiện, đủ trường; gộp đúng FR-075; không có nội dung trẻ trong nhật ký |
| TC-15 | Transfer | Chuyển CN1 → CN3 có đề nghị/chấp nhận, hết hạn 14 ngày, CN đích ngừng hoạt động | Đúng FR-078–FR-080 |
| TC-16 | Duplicate | Tên khác dấu/Unicode/khoảng trắng; trùng ngoài phạm vi; gộp hồ sơ | Cảnh báo không lộ dữ liệu ngoài phạm vi; gộp giữ lịch sử |
| TC-17 | Logs | Quét log kỹ thuật sau bộ test | Không có họ tên trẻ, ngày sinh, nội dung hồ sơ, tên tệp |
| TC-18 | Offline | Nháp offline khi mất quyền; đăng xuất; quá 7 ngày | Nháp bị xóa/từ chối đúng FR-073 |
| TC-19 | E2E | Luồng: tạo trẻ → ghi đồng ý → phân công → giáo viên mở thẻ trẻ → thêm sở thích → chuyên gia thêm và người thứ hai xác minh hồ sơ khám → dòng thời gian | Thành công trên điện thoại 360 px |
| TC-20 | Data safety | Tạo/nhập trẻ vào tổ chức không giả lập khi khóa "dữ liệu thật" tắt | Bị từ chối; mọi màn hình/tệp của tổ chức giả lập có nhãn GIẢ LẬP |
| TC-21 | Permission | Chủ TT/QL xem S3 không có lý do, có lý do, sau 30 phút; giáo viên mở tab Hồ sơ khám; truy vấn tầng dữ liệu thiếu điều kiện | Siêu dữ liệu / nội dung + audit lý do / hết hạn; chỉ khuyến nghị; 0 dòng (FR-033–FR-033b) |
| TC-22 | Data rights | Ghi nhận 4 loại yêu cầu dữ liệu, giao người xử lý, tới hạn, quá hạn, người yêu cầu chưa xác minh | Đủ trạng thái, cảnh báo đúng hạn, audit đủ (FR-018a) |
| TC-23 | Guardian | Trùng email/SĐT/tên giữa tài khoản và người giám hộ; quan hệ nhập từ Excel; chọn V2 khi khóa; đổi loại quan hệ đã xác minh | Không tự cấp quyền; "Chưa xác minh"; không chọn được; về "Chưa xác minh" (FR-027–FR-028) |
| TC-24 | Import | Tệp `.xlsm`, ô công thức/liên kết ngoài, tệp nén vượt giới hạn, sửa ô trên xem trước, hủy lô ở từng trạng thái, chạy lại lô gián đoạn | Từ chối / chỉ đọc giá trị / từ chối / kiểm tra lại / không tạo dữ liệu / 0 trùng (FR-056a, FR-063a) |
| TC-25 | Consent/AI | Interface trạng thái đồng ý với M5 thiếu, đã rút, mâu thuẫn; trẻ thật khi khóa dữ liệu thật tắt | Luôn "không được phép xử lý AI" (FR-017a) |
| TC-26 | Profile | Tạo hồ sơ chỉ 4 trường; nháp; trạng thái Chưa biết/Chưa đánh giá/Chưa có dữ liệu; lưu mục thiếu nguồn; chọn nguồn N6 | Tạo được; nháp hết hạn 7 ngày; hiển thị đúng; bị chặn; không chọn được (FR-042–FR-043a, FR-082a) |
| TC-27 | Permission | Giáo viên đọc yếu tố môi trường nhóm gia đình, mong muốn gia đình chưa chia sẻ/đã chia sẻ, khuyến nghị chưa chia sẻ/đã chia sẻ/đã tự thu hồi; Chuyên gia tư vấn đọc nội dung S3 không/có lý do | Không thấy / thấy đúng FR-025a, FR-033c; tư vấn: siêu dữ liệu / nội dung + audit |
| TC-28 | Guardian/Consent | Ghi đồng ý từ quan hệ chưa xác minh, "Hạn chế", không có thẩm quyền; xác minh + ghi đồng ý cùng buổi; danh sách người nhận thông tin với quan hệ chưa xác minh/hạn chế/kết thúc | Bị từ chối / thành công một luồng / chỉ quan hệ đã xác minh còn hiệu lực (FR-013a, FR-016, FR-016a) |
| TC-29 | Permission | Giáo viên, chuyên gia không/hết phân công, QL chi nhánh khác, Hành chính gửi lý do mở S3; chèn trực tiếp phiên mở có lý do bằng role ứng dụng; grant nền mất khi phiên đang mở | Từ chối ở API (audit `access.denied`) và tầng dữ liệu (không tạo phiên, 0 dòng S3); phiên mất hiệu lực ngay (FR-033a, FQ-2) |
| TC-30 | Consent/Job | Rút M1/M2/M5 khi job đang chờ và đang chạy (lô nhập, xử lý ảnh của trẻ, job AI mẫu dùng trong test); lưu ý `essential_safety` có/không xác nhận căn cứ | Job dừng tại điểm kiểm tra, không ghi thêm; lưu ý thiết yếu ẩn tới khi xác nhận, hiện tối thiểu kèm "Cần rà soát", không bị xóa (FR-017b, FR-018c) |
| TC-31 | Import | Cột S2 cho trẻ chưa có M1; M1 bị rút giữa xem trước và áp dụng; nhập lại sau khi có M1, hai lần | Trường bị từ chối hiện ở xem trước + báo cáo kết quả; giá trị không có trong staging/log/báo cáo lỗi; nhập lại không trùng (FR-056, FR-058, FR-060) |
| TC-32 | Files | ClamAV lỗi/quá thời gian/quá tải; tải/đọc/nhập tệp `pending`/`failed`/`infected` | Giữ cách ly, `failed` = chưa an toàn, không đọc/tải/nhập; giới hạn đồng thời được tuân thủ (FR-051a) |
| TC-33 | Integrity | Chia sẻ khuyến nghị không xác nhận; nguồn đổi phiên bản khi đang biên tập; mở nguồn từ bản chia sẻ | Từ chối / yêu cầu xem lại / mở đúng phiên bản gốc cho người có quyền S3 (FR-033c, FQ-7) |

## Success Criteria *(mandatory)*

### Measurable Outcomes

Các chỉ số SC-001, SC-002, SC-006, SC-008 đo bằng **prototype/sản phẩm với dữ liệu giả lập** trong buổi kiểm thử có kịch bản với nhân sự các chi nhánh.

- **SC-001**: ≥ 90% quản lý/nhân viên hành chính tham gia kiểm thử tạo được hồ sơ trẻ cơ bản kèm 1 người giám hộ trên điện thoại trong **≤ 3 phút**, không cần hỗ trợ.
- **SC-002**: Một chi nhánh nhập danh sách **150 trẻ** từ bảng tính (giả lập, định dạng khác mẫu) — gồm ánh xạ cột, xem trước, xử lý trùng và xác nhận — trong **≤ 20 phút**; 100% dòng lỗi cài sẵn được báo đúng số dòng và lý do; **0** hồ sơ trùng được tạo ngoài ý muốn; ≥ 95% cặp trùng cài sẵn được phát hiện.
- **SC-003**: **100%** kịch bản truy cập chéo tổ chức / chi nhánh / trẻ không được phân công / phụ huynh chưa xác minh trong bộ kiểm thử bị từ chối; 0 sự cố rò rỉ dữ liệu trẻ.
- **SC-004**: Mất quyền (kết thúc phân công, thu hồi liên kết, chuyển chi nhánh, trẻ nghỉ) có hiệu lực ở thao tác kế tiếp và trên mọi thiết bị trong **≤ 1 phút**.
- **SC-005**: **100%** lần xem nội dung S3, tải tệp và xuất dữ liệu xuất hiện trong nhật ký với đủ trường bắt buộc; 0 bản ghi nhật ký chứa nội dung hồ sơ trẻ.
- **SC-006**: *(mục tiêu UX cần kiểm chứng)* ≥ 80% lượt thử của giáo viên tìm thấy lưu ý an toàn, sở thích, điểm mạnh, nhu cầu hỗ trợ của một trẻ được phân công trong **≤ 10 giây / ≤ 2 lần chạm** từ màn hình "Học sinh"; thêm một sở thích trong **≤ 30 giây**. Không đạt → ghi vào backlog điều chỉnh UI.
- **SC-007**: **0** trường hợp hệ thống tạo, suy diễn hoặc thay đổi kết quả chẩn đoán; 100% kết quả khám hiển thị kèm cơ sở, ngày và trạng thái xác minh.
- **SC-008**: Prototype được kiểm thử với nhân sự từ **cả 7 chi nhánh** (tối thiểu 1 quản lý, 1 giáo viên, 1 chuyên gia mỗi chi nhánh hoặc tổng ≥ 14 người): ≥ 80% tác vụ hoàn thành không cần trợ giúp; điểm dễ sử dụng trung bình ≥ 4/5; mọi vấn đề mức nghiêm trọng được ghi nhận và xử lý trước plan UI. Nội dung đo: thời gian tạo hồ sơ, thời gian tìm thông tin, mức dễ hiểu, số thao tác, import, xác minh giám hộ, thông tin còn thiếu, khác biệt nghiệp vụ giữa chi nhánh. Chưa đủ 14 người thử **không chặn** phát triển: ghi số người thực tế và giới hạn của kết quả. Phản hồi được cập nhật vào backlog.
- **SC-009**: 100% trẻ trong trạng thái "Đang học" (dữ liệu giả lập kiểm thử) có bản ghi đồng ý M1 hợp lệ; 100% thao tác thiếu đồng ý tương ứng bị chặn ở kiểm thử tự động.
- **SC-010**: Bản xuất bí danh hóa chứa **0** định danh trực tiếp và **0** trường văn bản tự do (kiểm tra tự động trên bộ dữ liệu giả lập).
- **SC-011**: Chuyển chi nhánh giữ **100%** lịch sử (hồ sơ, tài liệu, dòng thời gian, đồng ý); 0 người ở chi nhánh cũ còn quyền sau chuyển (trừ người được chọn giữ lại).
- **SC-012**: Thẻ trẻ và danh sách trẻ (≤ 200 trẻ) hiển thị dùng được trong **≤ 3 giây** trên điện thoại Android tầm trung với mạng 4G thông thường.
- **SC-013**: **0** hồ sơ trẻ thật trong mọi môi trường trước cổng FR-116; bộ dữ liệu giả lập có ≥ 140 trẻ trên 7 chi nhánh, 100% được đánh dấu giả lập.
- **SC-014**: 100% lần Chủ TT/QL/Chuyên gia tư vấn xem nội dung S3 có lý do và sự kiện audit tương ứng; 100% lần người không có grant phù hợp gửi lý do bị từ chối ở API và tầng dữ liệu; 0 dòng nội dung S3 trả về trong kiểm thử truy vấn trực tiếp tầng dữ liệu thiếu điều kiện.
- **SC-015**: 100% yêu cầu dữ liệu trong kịch bản kiểm thử có trạng thái, hạn, người xử lý; 100% yêu cầu còn ≤ 7 ngày tới hạn hoặc quá hạn xuất hiện trong danh sách việc; 0 quyền phụ huynh được cấp do trùng email/số điện thoại/tên.
- **SC-016** *(mới, lần 3)*: Trong kiểm thử tự động: **0** tệp không ở trạng thái `clean` được đọc, tải hoặc nhập; **100%** job bị ảnh hưởng bởi rút đồng ý dừng tại điểm kiểm tra kế tiếp và không ghi thêm dữ liệu thuộc mục đích đã rút; **0** giá trị S2 bị từ chối xuất hiện trong staging, log hoặc báo cáo lỗi.

## Dependencies

- **Phụ thuộc cứng: 001** — ngữ cảnh tenant, kiểm tra quyền và cơ chế quyền theo đối tượng (001/FR-008, FR-008a), vai trò và phạm vi, nhật ký kiểm toán (001/FR-026–FR-029), kho tệp (001/FR-031, FR-031a), tác vụ nền (001/FR-034), khung xuất (001/FR-039), khung UI theo vai trò.
- **Có thể song song với: 003** (feature-dependencies.md) — điểm ghép nối duy nhất là danh mục DevelopmentDomain (mã ổn định); cần thống nhất trong plan của hai feature.
- **Được dùng bởi:** 004, 005, 006, 007, 008, 009, 010, 012, 014 (xem "Điểm mở rộng").
- **Quyết định founder:** D-02 ✅ 2026-12-03 (phương án A có bổ sung); D-31 ✅ (quyền xem S3) và D-32 ✅ (xác minh giám hộ, import hàng loạt) 2026-12-03 (Clarifications); D-27 ✅ (xác minh giám hộ); D-21 ✅, D-25 ✅ (chỉ dữ liệu giả lập trước cổng); D-06 Pending (không ảnh hưởng 002: QT SaaS không đọc dữ liệu trẻ).
- **Ngoài phần mềm:** NB-01 (mẫu bảng tính đã xóa dữ liệu, Q-02, Q-09), NB-03 (văn bản đồng ý, mục đích, bằng chứng xác minh giám hộ, thời hạn lưu trữ, quy tắc hai người giám hộ, tuổi lấy ý kiến của trẻ), NB-04 (rà soát bảo mật trước dữ liệu thật). Dịch vụ quét mã độc cho tệp tải lên: chọn trong plan (ưu tiên chạy trong hạ tầng, không gửi tệp ra ngoài; nếu có phí định kỳ cần founder duyệt — Hiến chương X).
- **Điều kiện trước `/speckit-plan`:** founder duyệt spec (Q1–Q3 đã trả lời 2026-12-03). Trước `/speckit-implement`: plan được duyệt; 001 đã merge.

## Out of Scope (thuộc feature khác hoặc giai đoạn sau)

- Đánh giá giáo dục đầu vào của trung tâm, mức hỗ trợ (D-18), mục tiêu, IEP → 004 (002 chỉ lưu kết quả đánh giá giáo dục đã có, FR-038a).
- Lịch học, buổi học, quan sát, điểm danh → 005/011; quản lý lớp/nhóm có cấu trúc → 011 (002 chỉ có nhãn văn bản).
- Bất kỳ xử lý AI nào (trích xuất từ tài liệu khám, OCR, tóm tắt) → 006/010; 002 không gửi dữ liệu ra ngoài.
- Cổng phụ huynh (xem báo cáo, tiến bộ, trao đổi), phụ huynh tự tải hồ sơ khám, phụ huynh tự cập nhật thông tin → 009.
- Phụ huynh tự rút đồng ý trực tuyến, yêu cầu truy cập/xuất/xóa tự phục vụ, vòng đời dữ liệu, cấu hình chính sách lưu trữ, xóa tự động theo thời hạn, xử lý yêu cầu nâng cao → 014 (trong R1–R2: sổ yêu cầu FR-018a + runbook FR-018b).
- Kết nối trực tiếp (API) với phần mềm khác hoặc Google Sheets; nhập hồ sơ khám, đồng ý, tệp hàng loạt → xem xét sau pilot.
- Tách hồ sơ đã gộp nhầm → runbook.
- Chia sẻ hồ sơ trẻ giữa các tổ chức khác nhau, chuyển trẻ sang tổ chức khác (ngoài xuất trọn bộ) → không làm (dữ liệu tenant tách biệt).
- Học phí, đăng ký học có phí → 012.
- Quyền hỗ trợ có thời hạn của QT SaaS → 013 (D-06).

## Definition of Done

1. Spec được founder duyệt (Q1–Q3 đã trả lời 2026-12-03); plan (có đánh giá dữ liệu cá nhân đầy đủ, cách tách biệt từng kênh dùng: DB, API, kho tệp, tác vụ nền, nhập/xuất, thông báo, log, sao lưu) đã duyệt.
2. Acceptance scenarios US1–US11 đã triển khai và có test; TC-01 → TC-33 đã **thực sự chạy** và đạt, kết quả ghi trong báo cáo hoàn thành.
3. Ma trận quyền 002 đã kiểm tra đủ ô; test truy cập chéo tenant và chéo chi nhánh đạt.
4. Luồng quan trọng (phân quyền theo trẻ, đồng ý, chuyển chi nhánh) có test viết trước (Hiến chương VII).
5. Giao diện responsive 360 px → máy tính; đủ trạng thái tải/rỗng/lỗi/offline.
6. Bộ dữ liệu giả lập 7 chi nhánh và prototype đã dùng trong ≥ 1 vòng kiểm thử UX; kết quả SC-008 được ghi lại (kể cả khi chưa đủ 14 người) và phản hồi đã cập nhật vào backlog.
7. Dữ liệu 002 có trong chức năng xuất; threat-model được cập nhật cho bề mặt mới (tệp y tế, nhập liệu, liên kết phụ huynh).
8. Giới hạn còn tồn tại và việc chờ NB-03 được ghi nhận; demo bằng dữ liệu giả lập cho founder.
9. Sáu runbook R1–R6 (FR-018b) đã viết, có người chịu trách nhiệm, được diễn tập ít nhất một lần bằng dữ liệu giả lập; phần pháp lý đánh dấu "chờ xác nhận trước G3 (NB-03)".
10. Có **ảnh chụp giao diện thực tế** (360 px và 1280 px, dữ liệu giả lập) sau mỗi nhóm chức năng quan trọng (tạo/quản lý trẻ, tổng quan giáo viên, góc nhìn chuyên gia, đồng ý, hồ sơ khám, nhập Excel, chuyển chi nhánh), lưu ở `docs/screenshots/002/`.

## Assumptions

- Quyết định Q1–Q3 và FQ-1 → FQ-7 của founder (2026-12-03) ghi ở mục Clarifications. Spec chưa được coi là đã duyệt cho tới khi founder duyệt toàn văn.
- Mở nội dung S3 có lý do: danh mục 5 lý do cố định, phiên 30 phút cho một trẻ, ghi chú 10–200 ký tự (chi tiết triển khai tự quyết; điều chỉnh sau kiểm chứng).
- Sổ yêu cầu dữ liệu: hạn mặc định 30 ngày, cảnh báo khi còn ≤ 7 ngày; giá trị chờ xác nhận trước G3 (NB-03).
- Trạng thái đầy đủ dùng 8 nhóm cố định (FR-043a); ngưỡng "≥ 3/9 lĩnh vực" là giả định, điều chỉnh sau kiểm chứng 7 chi nhánh.
- Nháp tạo hồ sơ hết hạn sau 7 ngày (thống nhất với FR-073).
- 7 chi nhánh thử nghiệm thuộc **một** tổ chức (Q-11, như 001); kiểm tra trùng và người giám hộ dùng chung có phạm vi tổ chức.
- **Không có dữ liệu trẻ thật** ở bất kỳ môi trường nào cho tới khi qua cổng FR-116 và founder bật khóa "dữ liệu thật" (FR-069); trước đó mọi kiểm thử, prototype, nhập liệu dùng dữ liệu giả lập đánh dấu rõ (D-21, D-25).
- Hồ sơ trẻ thuộc module lõi `core` (luôn bật); 002 không thêm khóa module mới. Feature sau (009, 006, 010) tự kiểm tra module của mình **và** trạng thái đồng ý (M4, M5).
- Độ tuổi điển hình 18 tháng – 12 tuổi; ngày sinh ở tương lai bị chặn; tuổi trên 18 chỉ bị cảnh báo (không chặn).
- 9 lĩnh vực phát triển + 4 mục cấu trúc riêng (điểm mạnh, sở thích, yếu tố môi trường, mong muốn gia đình) = đủ 13 mục của MR FR-012. Hồ sơ phát triển ở 002 là **mô tả bằng lời có nguồn**, không có thang điểm (thang mức hỗ trợ thuộc D-18/004).
- Cơ sở khám bên ngoài nhập dạng văn bản tự do có gợi ý từ các tên đã dùng trong tổ chức; không có danh mục cơ sở y tế quốc gia.
- "Xác minh" hồ sơ khám là đối chiếu với tài liệu gốc, không phải đánh giá lại chuyên môn; mặc định bật "xác minh bởi người thứ hai" (tổ chức nhỏ có thể tắt, có audit).
- Bằng chứng xác minh giám hộ chỉ lưu **loại** giấy tờ (giống C2 của 001); danh mục giấy tờ hợp lệ chờ NB-03.
- Hai người giám hộ khác ý kiến về đồng ý → áp dụng nguyên tắc thận trọng (coi như chưa đồng ý) cho tới khi NB-03 kết luận.
- Rút đồng ý → dữ liệu xử lý theo 5 nhóm FR-018c, đưa vào hàng chờ xử lý thủ công có hạn (mặc định 30 ngày, chờ NB-03), không xóa tự động trong 002.
- Thời hạn lưu trữ hồ sơ sau khi trẻ nghỉ: chưa cấu hình trong 002 (chờ NB-03/014); hồ sơ "Đã nghỉ" được giữ chỉ đọc. Nhật ký giữ ≥ 2 năm (001).
- Giới hạn nhập: 5.000 dòng/10 MB/tệp (một chi nhánh điển hình < 200 trẻ); tệp nguồn xóa sau 7 ngày; hoàn tác lô trong 48 giờ.
- Tài liệu đính kèm: ≤ 20 MB/tệp; HEIC được chuyển đổi; quét mã độc chạy trong hạ tầng của hệ thống (không gửi tệp tới dịch vụ bên ngoài) — chọn công cụ ở plan.
- Nhóm nhỏ hơn 5 trẻ được gộp thành "khác" trong bản xuất bí danh hóa (giảm nguy cơ nhận diện lại); ngưỡng có thể điều chỉnh theo NB-03.
- Gộp nhóm ghi nhật ký xem S1–S2 trong cửa sổ 15 phút là đủ cho truy vết; S3 và tệp ghi từng lần.
- Chuyên gia ở phạm vi chi nhánh chỉ thấy S0 của trẻ không được phân công (chặt hơn cách đọc "CN được cấp" trong ma trận R0 của 001); plan 002 sẽ đề xuất cập nhật ma trận chung qua quy trình thay đổi contract.
- Đề nghị chuyển chi nhánh hết hạn sau 14 ngày; xóa cứng hồ sơ tạo nhầm chỉ trong 7 ngày đầu.
- Mẫu bảng tính thật của chi nhánh chỉ được thu thập dạng tiêu đề cột/định dạng, đã xóa dữ liệu (NB-01).
