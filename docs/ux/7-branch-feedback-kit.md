# Bộ thu thập feedback thực tế từ 7 chi nhánh

**Phiên bản:** 0.1 — bản nháp, chờ founder xem
**Ngày:** 2026-12-03
**Liên quan:** `specs/002-student-profile/spec.md` (SC-001, SC-002, SC-006, SC-008, FR-071),
`specs/002-student-profile/tasks.md` (T165, T167–T170), `docs/product/product-backlog.md`, `docs/ux/ux-design.md` §7

Tài liệu này là bộ công cụ dùng chung cho mọi feature. Với 002, nó là đầu vào cho T165.
Kịch bản và kết quả từng vòng của 002 vẫn lưu ở `specs/002-student-profile/validation/`
(`kich-ban.md`, `phieu-ghi.md`, `vong-1.md`, `vong-2.md`). Tài liệu này không thay các tệp đó.

Quy ước mã FR: "MR FR-xxx" là mã trong Master Requirements. "002/FR-xxx" là mã trong spec 002.

---

## 1. Cơ chế thu feedback

### 1.1. Khi nào

| Đợt | Thời điểm | Nội dung chính |
|---|---|---|
| 002 – vòng 1 (T168) | Sau US1 + US2 của 002 | Tạo hồ sơ, thẻ trẻ giáo viên, thông tin còn thiếu |
| 002 – vòng 2 (T169) | Sau US3, US4, US7 của 002 | Đồng ý, hồ sơ khám, import, xác minh giám hộ; đo SC-001, SC-002, SC-006, SC-008 |
| Sau mỗi feature lớn | Khi có prototype hoặc bản demo chạy với dữ liệu giả lập | 003, 004, 005, 007, 008, 006, 009, 011… |
| Góp ý tự do | Bất kỳ lúc nào | Người dùng ghi phiếu ngắn, người điều phối gom theo đợt |

Mỗi đợt nên xong trong 2 tuần. Một buổi tại chi nhánh dài 45–60 phút.

### 1.2. Ai điều phối

- **Người điều phối chung** (founder chỉ định): lên lịch, giữ bộ câu hỏi, tổng hợp, chuyển vào backlog.
- **Đầu mối chi nhánh** (mỗi chi nhánh 1 người, thường là quản lý chi nhánh): mời người tham gia, chuẩn bị máy và phòng.
- **Người quan sát** (1 người/buổi): bấm giờ, đếm thao tác, ghi lỗi. Không gợi ý cho người thử.
- **Founder**: duyệt mọi thay đổi spec phát sinh từ feedback. Feedback không tự động đổi spec.

### 1.3. Kênh thu (chỉ đề xuất)

- Phiếu giấy ngắn, phát và thu ngay tại buổi.
- Biểu mẫu trực tuyến (ví dụ Google Form, Microsoft Forms) — chỉ khi đã qua rà soát dữ liệu ở mục 2.
- Bảng tổng hợp dạng bảng tính do người điều phối giữ.
- Phỏng vấn ngắn 1–1 sau buổi thử.

**Chọn công cụ cần founder duyệt.** Tài liệu này không tích hợp dịch vụ nào vào sản phẩm.
Công cụ được chọn phải nằm trong danh sách đã duyệt. Không dùng công cụ gửi dữ liệu ra nước ngoài khi chưa duyệt.

### 1.4. Cách tổng hợp vào backlog

1. Sau mỗi buổi: người quan sát điền **mẫu ghi kết quả một buổi** (mục 4.1) trong 24 giờ.
2. Người điều phối rà soát dữ liệu nhận diện (mục 2.3), rồi mới nhập vào bảng tổng hợp.
3. Cuối đợt: điền **mẫu tổng hợp 7 chi nhánh** (mục 4.2).
4. Mỗi vấn đề được phân loại theo bảng dưới đây.
5. Vấn đề mức **Nghiêm trọng** hoặc **Cao** chuyển thành mục backlog (mục 4.3).
6. Mục backlog ghi vào `docs/product/product-backlog.md`, đúng mục feature (ví dụ 002 → T170).
7. Nếu cần đổi yêu cầu trong spec: ghi vào `docs/decisions/decisions-for-approval.md` để founder quyết.

**Mẫu phân loại một vấn đề:**

| Trường | Giá trị |
|---|---|
| Mã | FB-<feature>-<đợt>-<số> (ví dụ FB-002-V1-07) |
| Vấn đề | Mô tả ngắn, khái quát, không có thông tin nhận diện |
| Chủ đề | Một trong 10 chủ đề ở mục 3.1 |
| Vai trò | Giáo viên / Chuyên gia / Quản lý CN / Chủ TT / Hành chính-kế toán / Phụ huynh |
| Chi nhánh | CN1–CN7 (hoặc "nhiều chi nhánh") |
| Số người gặp | Ví dụ 5/14 |
| Mức độ | Nghiêm trọng / Cao / Trung bình / Thấp (định nghĩa dưới đây) |
| Đề xuất | Ý người dùng + ý người điều phối, tách riêng |
| Liên kết | FR, SC, feature, mục backlog (ví dụ 002/FR-082, SC-001, PB-002-01) |
| Loại | Lỗi UX / Thiếu thông tin / Khác biệt nghiệp vụ / Yêu cầu mới / Hiểu sai |
| Trạng thái | Mới / Đã chuyển backlog / Chờ founder / Không làm (ghi lý do) |

**Mức độ:**

- **Nghiêm trọng:** không hoàn thành được nhiệm vụ, hoặc có nguy cơ sai quyền, lộ dữ liệu, an toàn của trẻ.
- **Cao:** hoàn thành được nhưng cần trợ giúp, hoặc sai sót dễ xảy ra.
- **Trung bình:** chậm, khó hiểu, phải thử nhiều lần.
- **Thấp:** góp ý thẩm mỹ, từ ngữ, thứ tự.

---

## 2. Quy tắc dữ liệu

### 2.1. Dùng gì

- Chỉ dùng **prototype** hoặc bản demo với **bộ dữ liệu giả lập** (002/FR-070, FR-071).
- Tổ chức thử: "Trung tâm Mẫu (GIẢ LẬP)", chi nhánh CN1–CN7.
- Mẫu bảng tính thật của chi nhánh: chỉ nhận bản **đã xóa dữ liệu**, chỉ giữ tiêu đề cột và định dạng (T167).

### 2.2. Không được làm

- KHÔNG ghi tên, biệt danh, ngày sinh, mã học sinh, địa chỉ, trường học, tên phụ huynh của trẻ thật.
- KHÔNG chụp, gửi hay lưu ảnh, video, ghi âm có trẻ.
- KHÔNG thu giấy tờ, hồ sơ khám, kết quả đánh giá, IEP của trẻ thật, kể cả bản chụp.
- KHÔNG gửi dữ liệu nhạy cảm của trẻ vào công cụ quản lý feedback, bảng tính chung, nhóm chat.
- KHÔNG đưa dữ liệu của trẻ vào công cụ AI dùng để phát triển phần mềm (trợ lý lập trình, chatbot…).
- KHÔNG chụp màn hình phần mềm đang dùng ở chi nhánh nếu màn hình có dữ liệu trẻ.

### 2.3. Hướng dẫn người tham gia

Đọc to trước mỗi buổi:

> "Hôm nay chúng ta dùng dữ liệu giả. Khi kể tình huống thật, anh chị vui lòng nói khái quát.
> Ví dụ: 'một bé 4 tuổi chưa nói được câu ngắn', không nói tên hay chi tiết nhận ra được bé."

Ví dụ khái quát hóa:

| Không nên | Nên |
|---|---|
| "Bé Nguyễn Văn A lớp chồi 2 hay bỏ chạy" | "Một trẻ mẫu giáo hay rời chỗ khi chuyển hoạt động" |
| "Mẹ bé B làm ở bệnh viện X không chịu ký" | "Một phụ huynh chưa đồng ý ký vì lo về dữ liệu" |
| "Hồ sơ khám của bé C ghi tự kỷ mức 2" | "Hồ sơ khám có kết luận và mức độ, cần chỗ ghi riêng" |

### 2.4. Rà soát trước khi nhập

Người điều phối làm trước khi nhập bất kỳ ghi chép nào vào bảng tổng hợp:

1. Đọc từng câu trả lời mở và ghi chú quan sát.
2. Xóa hoặc thay bằng mô tả khái quát mọi tên, ngày sinh, địa chỉ, số điện thoại, chi tiết nhận diện.
3. Hủy bản giấy có thông tin nhận diện sau khi đã chép bản sạch.
4. Đánh dấu "Đã rà soát" và ngày rà soát trên mẫu ghi buổi.
5. Nếu phát hiện dữ liệu thật đã lọt vào công cụ: báo founder ngay, xóa, ghi lại sự việc.

Thông tin người thử: chỉ ghi vai trò, chi nhánh, mã người thử (P01…). Không ghi tên nhân viên vào bảng tổng hợp.

---

## 3. Bộ câu hỏi theo vai trò

### 3.1. Mười chủ đề

| # | Chủ đề | Liên kết chính |
|---|---|---|
| C1 | Thông tin hồ sơ còn thiếu | 002 (002/FR-043a, MR FR-010, FR-012) |
| C2 | Biểu mẫu không phù hợp | 002, 004, 005 |
| C3 | Thao tác khó | Mọi feature |
| C4 | Quy trình xác minh phụ huynh | 002 (002/FR-026–FR-028, D-32) |
| C5 | Quy trình đánh giá trẻ | 004 (MR FR-030) |
| C6 | Quy trình xây dựng chương trình | 004 (MR FR-031–FR-035) |
| C7 | Các loại mục tiêu giáo dục | 003 (MR FR-020, FR-021) |
| C8 | Cách giáo viên ghi nhận kết quả | 005, 006 (MR FR-040–FR-044) |
| C9 | Báo cáo phụ huynh | 008, 009 (MR FR-062, FR-081) |
| C10 | Nhu cầu quản lý nhiều chi nhánh | 011, 002 (MR FR-002, FR-094) |

**Ma trận vai trò × chủ đề:**

| Vai trò | C1 | C2 | C3 | C4 | C5 | C6 | C7 | C8 | C9 | C10 |
|---|---|---|---|---|---|---|---|---|---|---|
| Giáo viên | x | | x | | | | x | x | x | |
| Chuyên gia | x | x | | | x | x | x | | x | |
| Quản lý chi nhánh | x | | x | x | | | | | x | x |
| Chủ trung tâm | | x | | x | | | | | | x |
| Hành chính/kế toán | x | x | x | x | | | | | | |
| Phụ huynh | x | | x | x | | | | | x | |

### 3.2. Cách dùng

- Mỗi vai trò 6–10 câu, làm trong ≤ 10 phút.
- Thang 1–5: 1 = rất không đồng ý / rất khó; 5 = rất đồng ý / rất dễ.
- Câu mở: nhắc lại quy tắc khái quát hóa (mục 2.3).
- Chỉ hỏi phần đã có trên prototype. Phần chưa có: bỏ câu hoặc hỏi về cách làm hiện nay.
- Câu trước phiếu luôn có: mã người thử, vai trò, chi nhánh, thâm niên (< 1 năm / 1–3 năm / > 3 năm), thiết bị dùng.

### 3.3. Giáo viên (8 câu)

1. (1–5) Tôi tìm được lưu ý an toàn, sở thích, điểm mạnh của trẻ nhanh. *(C3, SC-006)*
2. (1–5) Thẻ trẻ có đủ thông tin tôi cần trước buổi dạy. *(C1)*
3. Thông tin nào anh chị cần trước buổi dạy mà chưa thấy trên thẻ trẻ? *(C1)*
4. (1–5) Thao tác trên điện thoại dễ làm khi đang trông trẻ. *(C3)*
5. Bước nào làm anh chị phải dừng lại, đoán, hoặc hỏi người khác? *(C3)*
6. Hiện anh chị ghi kết quả buổi học thế nào (giấy, sổ, điện thoại)? Mất bao lâu mỗi buổi? *(C8)*
7. Mục tiêu nào hay gặp nhưng khó ghi nhận? Ví dụ khái quát. *(C7, C8)*
8. Phụ huynh hay hỏi gì nhất về con mà anh chị khó trả lời? *(C9)*

### 3.4. Chuyên gia — phụ trách / tư vấn (9 câu)

Ghi rõ trên phiếu: Chuyên gia phụ trách hay Chuyên gia tư vấn.

1. (1–5) Hồ sơ phát triển cá nhân đủ để tôi bắt đầu đánh giá. *(C1)*
2. Thông tin nào anh chị luôn phải hỏi lại gia đình hoặc giáo viên? *(C1)*
3. (1–5) Các trường hồ sơ khám (cơ sở, ngày, kết quả, khuyến nghị) phù hợp cách trung tâm đang lưu. *(C2)*
4. Công cụ/thang đánh giá nào chi nhánh đang dùng? Kết quả ghi ở đâu? *(C5)*
5. Từ đánh giá đến chương trình, các bước và người duyệt hiện nay là gì? *(C6)*
6. (1–5) Bao lâu nên xem lại chương trình một lần là hợp lý? Ghi số tuần: ___ *(C6)*
7. Anh chị dùng những loại mục tiêu nào (kỹ năng, hành vi, mức hỗ trợ, tiêu chí đạt)? Còn thiếu loại nào? *(C7)*
8. (1–5) Tôi tin thông tin "nguồn" và "trạng thái đầy đủ" trên hồ sơ. *(C1, 002/FR-042, FR-043a)*
9. Báo cáo cho phụ huynh nên có gì, và không nên có gì? *(C9)*

### 3.5. Quản lý chi nhánh (9 câu)

1. (1–5) Tôi tạo được hồ sơ trẻ kèm 1 người giám hộ nhanh, không cần trợ giúp. *(C3, SC-001)*
2. Lúc tiếp nhận trẻ, giấy tờ nào chi nhánh đang thu? Chỉ kể loại giấy, không đưa bản thật. *(C1, C4)*
3. (1–5) Quy trình xác minh người giám hộ trên prototype khớp cách chi nhánh đang làm. *(C4)*
4. Khi nào anh chị thấy khó chắc ai là người giám hộ có thẩm quyền? Ví dụ khái quát. *(C4)*
5. (1–5) Nhập danh sách trẻ từ bảng tính dễ hiểu (ánh xạ cột, xem trước, xử lý trùng). *(C3, SC-002)*
6. Danh sách nào anh chị cần xem hằng tuần mà chưa có (thiếu người phụ trách, thiếu đồng ý…)? *(C1, C10)*
7. Chi nhánh anh chị làm khác chi nhánh khác ở điểm nào (quy trình, biểu mẫu, tên gọi)? *(C10)*
8. Báo cáo phụ huynh hiện gửi bao lâu một lần, qua kênh nào, ai duyệt? *(C9)*
9. (1–5) Nhìn chung, prototype dễ sử dụng. *(SC-008)*

### 3.6. Chủ trung tâm (7 câu)

1. (1–5) Tôi theo dõi được tình hình cả 7 chi nhánh từ một chỗ. *(C10)*
2. Số liệu nào anh chị cần so sánh giữa các chi nhánh? *(C10)*
3. Điểm nào nên thống nhất cho mọi chi nhánh, điểm nào để chi nhánh tự quyết? *(C10, C2)*
4. (1–5) Người xác minh giám hộ là Quản lý chi nhánh hoặc Chủ TT là hợp lý. *(C4, D-32)*
5. Có trường hợp nào nên mở xác minh hàng loạt không? Cần điều kiện gì? *(C4, 002/FR-027b)*
6. Biểu mẫu nào giữa các chi nhánh đang khác nhau nhiều nhất? *(C2)*
7. Điều gì sẽ khiến anh chị chưa yên tâm khi cho chi nhánh dùng thật? *(mở)*

### 3.7. Hành chính / kế toán (7 câu)

1. (1–5) Tôi nhập được hồ sơ trẻ và người giám hộ trên điện thoại trong ≤ 3 phút. *(C3, SC-001)*
2. (1–5) Bốn trường bắt buộc khi tạo trẻ là đủ cho lúc tiếp nhận. *(C2, 002/FR-082)*
3. Trường nào anh chị luôn ghi mà prototype chưa có? Trường nào thừa? *(C1, C2)*
4. Bảng tính hiện tại có những cột gì? Chỉ nêu tên cột. *(C2, T167)*
5. (1–5) Thông báo lỗi khi nhập tệp dễ hiểu, sửa được ngay. *(C3, 002/FR-063a)*
6. Phụ huynh thường cung cấp thông tin liên hệ thế nào? Có mấy người liên hệ cho một trẻ? *(C4)*
7. Bước nào anh chị muốn bỏ hoặc gộp? *(C3)*

### 3.8. Phụ huynh (6 câu) — chỉ khi có prototype phù hợp

Chỉ hỏi khi có prototype cổng phụ huynh (009) hoặc màn hình liên kết tài khoản. Không bắt buộc cho 002.
Phụ huynh tham gia tự nguyện. Không hỏi về tình trạng của con.

1. (1–5) Tôi hiểu vì sao trung tâm cần xác minh tôi là người giám hộ. *(C4)*
2. (1–5) Các bước liên kết tài khoản với con dễ làm. *(C3, C4)*
3. (1–5) Tôi hiểu mình đồng ý cho trung tâm dùng thông tin vào việc gì. *(C1, 002/FR-015)*
4. Báo cáo về con, anh chị muốn nhận bao lâu một lần, dạng nào? *(C9)*
5. Trong báo cáo, phần nào quan trọng nhất? Phần nào khó hiểu? *(C9)*
6. Có điều gì làm anh chị lo khi thông tin của con ở trên phần mềm? *(mở)*

---

## 4. Quan sát nhiệm vụ cho 002 (task-based)

Người thử tự làm, nói to suy nghĩ. Người quan sát không gợi ý. Nếu người thử bí > 2 phút hoặc xin trợ giúp: ghi "cần trợ giúp", hỗ trợ, rồi làm tiếp.

| # | Nhiệm vụ | Vai trò | Mục tiêu | Liên kết |
|---|---|---|---|---|
| N1 | Tạo hồ sơ trẻ giả lập kèm 1 người giám hộ, trên điện thoại | QL CN, Hành chính | ≤ 3 phút, không trợ giúp | SC-001, 002/FR-082 |
| N2 | Mở trẻ được phân công, tìm lưu ý an toàn, sở thích, điểm mạnh, nhu cầu hỗ trợ | Giáo viên, Chuyên gia | ~10 giây | SC-006, 002/FR-083a |
| N3 | Nhập tệp giả lập (định dạng khác mẫu): ánh xạ cột, xem trước, sửa lỗi, xử lý trùng, xác nhận | QL CN, Hành chính | 150 trẻ ≤ 20 phút | SC-002, 002/FR-056–FR-063a |
| N4 | Xác minh quan hệ giám hộ: chọn phương thức, ghi loại bằng chứng, xác nhận | QL CN, Chủ TT | Không trợ giúp, không sai quyền | 002/FR-026–FR-028, D-32 |

**Đo cho mỗi nhiệm vụ:**

- Thời gian: từ lúc bắt đầu đến lúc xong (giây).
- Số thao tác: chạm/nhấp, kể cả quay lại.
- Lỗi: bấm nhầm, nhập sai, đi sai màn hình, hiểu sai thông báo.
- Hoàn thành: Tự làm xong / Xong nhờ trợ giúp / Không xong.
- Mức dễ (người thử tự chấm 1–5) ngay sau nhiệm vụ.
- Ghi chú: chỗ dừng lại, câu nói đáng chú ý (đã khái quát hóa).

---

## 5. Mẫu ghi kết quả

### 5.1. Mẫu ghi một buổi

```
Feature/đợt: ______   Ngày: ______   Chi nhánh: CN__
Người điều phối: (mã) ___   Người quan sát: (mã) ___
Prototype/phiên bản: ______   Bộ dữ liệu: giả lập [ ] đã kiểm tra
Đã đọc quy tắc dữ liệu cho người thử [ ]

Người thử:
| Mã  | Vai trò | Thâm niên | Thiết bị |
|-----|---------|-----------|----------|
| P01 |         |           |          |

Nhiệm vụ:
| Mã người | Nhiệm vụ | Thời gian (giây) | Số thao tác | Số lỗi | Hoàn thành (Tự/Trợ giúp/Không) | Dễ (1–5) | Ghi chú |
|----------|----------|------------------|-------------|--------|-------------------------------|----------|---------|

Điểm thang 1–5 (trung bình theo câu): ______
Câu trả lời mở chính (đã khái quát hóa): ______
Khác biệt nghiệp vụ của chi nhánh này: ______
Vấn đề phát hiện (mã FB, mức độ): ______
Rà soát dữ liệu nhận diện: [ ] Đã rà soát — ngày ____ — người rà soát (mã) ____
```

### 5.2. Mẫu tổng hợp 7 chi nhánh

**Bảng A — Người thử và chỉ số:**

| Chi nhánh | Số người thử (GV / CG / QL / HC / khác) | Tác vụ tự hoàn thành (%) | Điểm dễ dùng TB | N1 TB (giây) | N2 TB (giây) | N3 TB (phút) | N4 tự làm (%) | Số vấn đề Nghiêm trọng / Cao |
|---|---|---|---|---|---|---|---|---|
| CN1 | | | | | | | | |
| CN2 | | | | | | | | |
| CN3 | | | | | | | | |
| CN4 | | | | | | | | |
| CN5 | | | | | | | | |
| CN6 | | | | | | | | |
| CN7 | | | | | | | | |
| **Tổng** | **__ / mục tiêu ≥ 14** | **mục tiêu ≥ 80%** | **mục tiêu ≥ 4/5** | **≤ 180** | **~10** | **≤ 20** | | |

**Bảng B — Vấn đề theo chủ đề:**

| Mã FB | Chủ đề | Vấn đề | Vai trò | Chi nhánh | Số người gặp | Mức độ | Đề xuất | Liên kết FR/feature | Trạng thái |
|---|---|---|---|---|---|---|---|---|---|

**Bảng C — Khác biệt nghiệp vụ giữa chi nhánh (ghi riêng, không gộp thành lỗi):**

| Nội dung | CN1 | CN2 | CN3 | CN4 | CN5 | CN6 | CN7 | Đề xuất: thống nhất / cấu hình theo chi nhánh / chờ founder |
|---|---|---|---|---|---|---|---|---|
| Ví dụ: giấy tờ thu khi tiếp nhận | | | | | | | | |
| Ví dụ: tần suất báo cáo phụ huynh | | | | | | | | |

**Giới hạn của kết quả:** ghi số người thực tế, vai trò thiếu, chi nhánh thiếu, thiết bị chưa thử.

### 5.3. Mẫu chuyển thành mục backlog

```
- PB-<feature>-<số> <Tiêu đề ngắn> (<FR liên quan>)
  Nguồn: FB-<...>, FB-<...> — đợt <...>, <số> người / <số> chi nhánh
  Vấn đề: <mô tả khái quát>
  Đề xuất: <thay đổi đề xuất>
  Mức độ: <Nghiêm trọng/Cao/Trung bình/Thấp>
  Ảnh hưởng spec: Không / Có — cần founder duyệt (ghi mã D-xx)
  Khác biệt chi nhánh: <nếu có — cấu hình theo chi nhánh hay thống nhất>
```

Ví dụ (giả định, chỉ để minh họa):

```
- PB-002-13 Gợi ý thứ tự trường trên bước "Người giám hộ" (002/FR-082)
  Nguồn: FB-002-V1-03, FB-002-V1-09 — vòng 1, 5 người / 3 chi nhánh
  Vấn đề: người thử tìm ô số điện thoại lâu do nằm dưới cùng.
  Đề xuất: đưa số điện thoại lên ngay sau họ tên.
  Mức độ: Trung bình
  Ảnh hưởng spec: Không
  Khác biệt chi nhánh: không
```

---

## 6. Mục tiêu và giới hạn

- **≥ 14 người thử là mục tiêu, không chặn phát triển** (SC-008). Mong muốn: mỗi chi nhánh ≥ 1 quản lý, 1 giáo viên, 1 chuyên gia.
- Chưa đủ 14 người: vẫn ghi kết quả, ghi rõ số người thực tế và giới hạn.
- Vấn đề mức Nghiêm trọng phải được ghi nhận và xử lý trước khi chốt plan UI (SC-008).
- **Khác biệt nghiệp vụ giữa chi nhánh được ghi riêng** (Bảng C). Không coi là lỗi. Founder quyết thống nhất hay cho cấu hình.
- Feedback không tự đổi spec. Đổi spec cần founder duyệt.
- Không có dữ liệu trẻ thật ở bất kỳ bước nào trước cổng MR FR-116.
