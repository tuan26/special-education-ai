# Feature Specification: Thư viện giáo dục — hệ thống kiến thức chuyên môn có kiểm định

**Feature Branch**: `agent/003-spec` (thư mục `specs/003-educational-goal-library`)

**Created**: 2026-12-08

**Status**: Draft — chờ `/speckit-clarify` và founder duyệt

**Input**: Yêu cầu founder 2026-12-08 (mục V–VIII), Master Requirements v2.0 FR-020 → FR-025, backlog PB-003-01 → PB-003-08,
nghiên cứu `docs/research/003-education-library-research.md` (bản 2) và `docs/research/003-sample-content-draft.md`.

> **Cảnh báo bắt buộc.** Mọi nội dung chuyên môn mẫu nhắc tới trong spec này là **bản nháp, chưa được chuyên gia kiểm
> định, không dùng cho trẻ thật** (Hiến chương III, IV). Spec mô tả **hệ thống** quản lý kiến thức; nội dung chính thức
> do chuyên gia biên soạn và kiểm định (D-09).

## Mục tiêu

Feature 003 xây **nền tảng chuyên môn** cho toàn bộ hệ thống giáo dục cá nhân hóa: một hệ thống kiến thức giáo dục có
cấu trúc (lĩnh vực → nhóm kỹ năng → kỹ năng → mục tiêu → hoạt động → tiêu chí đo), mỗi mục có nguồn tham khảo, mức bằng
chứng, điều kiện áp dụng, giới hạn, phiên bản và người kiểm định. Thư viện phục vụ ba nhóm:

1. **Giáo viên** tìm nhanh hoạt động và hiểu cách thực hiện, cách hỗ trợ, cách ghi nhận kết quả.
2. **Chuyên gia** có đủ thông tin (kỹ năng nền, điều kiện áp dụng, tiêu chí đo, nguồn, mức bằng chứng) để chọn mục tiêu
   phù hợp khi lập IEP (004).
3. **AI ở 004 và 010** truy xuất nội dung **đã kiểm định và đã công bố** qua một data contract rõ ràng, có trích nguồn.

003 **không** chứa dữ liệu của trẻ, **không** lập IEP, **không** triển khai AI tạo IEP. Thư viện không phải hệ thống
quản lý tài liệu: tài liệu nội bộ chỉ là một phần nhỏ, phần chính là kiến thức có cấu trúc.

## Clarifications

### Session 2026-12-08 (mặc định từ yêu cầu founder và nghiên cứu — chờ `/speckit-clarify`)

- Trạng thái nội dung theo founder 2026-12-08: **Draft → Review Requested → Approved → Published → Deprecated →
  Archived** (thay bộ 4 trạng thái của nghiên cứu bản 2 mục 11.11 và bộ 5 trạng thái của MR FR-024). "Approved" = người
  kiểm định đồng ý về chuyên môn; "Published" = được hiển thị cho người dùng và cho AI. → FR-030 → FR-036.
- Lĩnh vực phát triển dùng **đúng 9 mã đã chốt ở 002** (`development_domains`); 003 không tạo bảng lĩnh vực thứ hai. → FR-001.
- Thang mức hỗ trợ dùng **5 mức đề xuất của D-18** làm mặc định cấu hình được (mã và thứ tự cố định, tên hiển thị đổi
  được theo tổ chức); D-18 còn chờ founder duyệt trước spec 004. → FR-021.
- Kỹ năng nền là **gợi ý sư phạm, không phải cổng chặn**; đồ thị không chu trình; không dùng độ tuổi làm điều kiện cứng.
  → FR-004, FR-005.
- Thư viện **không có trường chẩn đoán** và không có "gói theo chẩn đoán"; AI lọc theo hồ sơ (kỹ năng, mức hỗ trợ,
  phương thức giao tiếp, sở thích, nhu cầu hỗ trợ), không theo chẩn đoán. → FR-006, FR-062.

### Session 2026-12-08 (founder trả lời — D-42 → D-45)

- Q: Thư viện chung do ai biên soạn và sở hữu? → A: **Vai trò nền tảng** do founder chỉ định chuyên gia; luôn kiểm định độc lập; nội dung riêng của trung tâm không tự động lên thư viện chung (D-42). → FR-031, ma trận quyền.
- Q: Mức bằng chứng D có vào nguồn AI? → A: **Không**; chỉ A–C đã công bố (D-43). → FR-058, FR-063.
- Q: Hành vi thách thức trong R1? → A: **Chỉ kỹ năng thay thế tích cực** (xin nghỉ, xin giúp bằng phương thức của trẻ), bắt buộc kiểm định viên hành vi; không quy trình giảm hành vi (D-44). → FR-018, Out of Scope.
- Q: Cảm giác, vận động miệng, ăn uống? → A: **Điều chỉnh môi trường** + mục tiêu trẻ tự yêu cầu điều chỉnh + đánh dấu cần chuyên gia chuyên ngành; không can thiệp chuyên sâu (D-45). → FR-018, Out of Scope.

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Giáo viên tìm và hiểu cách thực hiện một hoạt động (Priority: P1)

Cô giáo cần một hoạt động luyện "yêu cầu đồ vật" cho trẻ thích ô tô, chưa có lời nói. Cô gõ "yeu cau" (không dấu), lọc
lĩnh vực Giao tiếp, nhu cầu hỗ trợ "chưa có lời nói", sở thích "đồ vật", giáo cụ có sẵn ở lớp; mở hoạt động, đọc các bước
đánh số, cách hỗ trợ theo từng mức, cách làm dễ hơn/khó hơn, lưu ý an toàn, điều kiện dừng và cách ghi kết quả — trên
điện thoại.

**Why this priority**: Giá trị hằng ngày lớn nhất; giáo viên là người dùng đông nhất (Hiến chương V).

**Independent Test**: Với bộ nội dung mẫu đã công bố trong tổ chức giả lập, giáo viên tìm được và mở hoạt động phù hợp
trong ≤ 60 giây ở màn hình 360 px.

**Acceptance Scenarios**:

1. **Given** thư viện có hoạt động đã công bố gắn lĩnh vực Giao tiếp và nhu cầu "chưa có lời nói", **When** giáo viên gõ
   "yeu cau do vat", **Then** kết quả có hoạt động đó (tìm không phân biệt dấu, hoa thường).
2. **Given** giáo viên mở một hoạt động, **When** trang hiển thị, **Then** thấy theo thứ tự: mục đích, giáo cụ, các bước,
   cách hỗ trợ, điều chỉnh độ khó, cách ghi kết quả, lưu ý an toàn, điều kiện dừng, nguồn và trạng thái kiểm định.
3. **Given** một mục ở trạng thái Draft hoặc Review Requested, **When** giáo viên tìm kiếm, **Then** mục đó không xuất hiện.
4. **Given** hoạt động có lưu ý an toàn "nguy cơ hóc", **When** giáo viên mở, **Then** lưu ý hiển thị nổi bật trước các bước.

---

### User Story 2 — Chuyên gia chọn mục tiêu phù hợp với đủ thông tin chuyên môn (Priority: P1)

Chuyên gia phụ trách duyệt thư viện để chuẩn bị IEP: lọc theo lĩnh vực, kỹ năng, kỹ năng nền, phương thức giao tiếp, mức
hỗ trợ; mở mục tiêu xem mô tả hành vi quan sát được, điều kiện áp dụng/không áp dụng, kỹ năng nền (bắt buộc/hỗ trợ), tiêu
chí đo và tiêu chí đạt, phương pháp hỗ trợ, hoạt động liên quan, nguồn khoa học, mức bằng chứng, giới hạn, phiên bản, người
kiểm định; xem kỹ năng tiếp theo trong đồ thị.

**Why this priority**: Chất lượng IEP ở 004 phụ thuộc trực tiếp vào thông tin này.

**Independent Test**: Chuyên gia đi từ một kỹ năng tới kỹ năng nền và kỹ năng kế tiếp, mở mục tiêu và hoạt động liên quan,
mà không cần rời thư viện.

**Acceptance Scenarios**:

1. **Given** mục tiêu G có hai kỹ năng nền (một REQUIRED, một SUPPORTIVE), **When** chuyên gia mở G, **Then** thấy cả hai,
   phân biệt loại, mở được từng kỹ năng nền.
2. **Given** chuyên gia lọc "kỹ năng nền = SOC.RSP.001", **When** áp dụng, **Then** thấy các kỹ năng/mục tiêu nhận nó làm
   kỹ năng nền.
3. **Given** mục tiêu có mức bằng chứng C, **When** hiển thị, **Then** kèm nhãn "dựa trên đồng thuận chuyên gia".

---

### User Story 3 — Biên soạn và kiểm định nội dung độc lập, có phiên bản (Priority: P1)

Người biên soạn (chuyên gia được chỉ định) tạo kỹ năng/mục tiêu/hoạt động ở Draft, hệ thống kiểm tra cấu trúc tự động,
người biên soạn gửi kiểm định; người kiểm định (khác người biên soạn) duyệt theo checklist hoặc trả về kèm góp ý; người
quản lý thư viện công bố. Sửa một mục đã công bố tạo phiên bản mới ở Draft; bản đang công bố vẫn dùng cho tới khi bản mới
được công bố.

**Why this priority**: Không có kiểm định thì không có nội dung dùng được cho trẻ hay cho AI (Hiến chương III, IV).

**Independent Test**: Đưa 15 mục mẫu Draft qua đủ vòng đời trong tổ chức giả lập; người biên soạn không tự duyệt được mục
của mình; lịch sử phiên bản đầy đủ.

**Acceptance Scenarios**:

1. **Given** mục tiêu thiếu tiêu chí đo hoặc thiếu nguồn, **When** người biên soạn gửi kiểm định, **Then** bị từ chối kèm
   danh sách trường thiếu.
2. **Given** người biên soạn A, **When** A mở mục của mình ở Review Requested, **Then** không có nút "Duyệt" và API từ chối.
3. **Given** mục Published v2, **When** người biên soạn sửa, **Then** tạo v3 ở Draft; người dùng vẫn thấy v2.
4. **Given** v3 được công bố, **When** công bố xong, **Then** v2 chuyển Deprecated (lý do "thay thế bởi v3"), IEP đang tham
   chiếu v2 không đổi.
5. **Given** cạnh kỹ năng nền tạo chu trình, **When** gửi kiểm định, **Then** bị từ chối, chỉ rõ chu trình.

---

### User Story 4 — Hệ thống đo lường đa dạng theo từng mục tiêu (Priority: P1)

Mỗi mục tiêu chọn **một chỉ số chính** (và tối đa một chỉ số phụ) trong danh mục loại đo: tần suất, thời lượng, số lần thực
hiện, số cơ hội/tỷ lệ đúng, tỷ lệ thực hiện độc lập, số bước hoàn thành (phân tích nhiệm vụ), mức hỗ trợ, độ trễ, khái
quát hóa, duy trì, quan sát định tính; tiêu chí đạt khai báo theo đúng loại chỉ số.

**Why this priority**: 005 và 007 ghi nhận và phân tích tiến bộ theo đúng định nghĩa này; không dùng một tỷ lệ % chung.

**Independent Test**: Tạo mục tiêu với mỗi loại chỉ số; hệ thống từ chối tiêu chí không tương thích (ví dụ "80%" cho chỉ
số thời lượng).

**Acceptance Scenarios**:

1. **Given** chỉ số chính "số bước hoàn thành", **When** khai báo tiêu chí, **Then** phải chọn danh sách bước từ hoạt động
   hoặc khai báo bước, và tiêu chí tính trên số bước độc lập.
2. **Given** chỉ số "tỷ lệ đúng", **When** khai báo, **Then** bắt buộc số cơ hội tối thiểu mỗi buổi.
3. **Given** "không có cơ hội quan sát", **When** 005 ghi nhận sau này, **Then** contract phân biệt với giá trị 0.

---

### User Story 5 — Thư viện riêng của trung tâm (Priority: P2)

Trung tâm tạo mục tiêu, hoạt động riêng và lưu tài liệu nội bộ; sao chép một mục của thư viện chung thành bản nháp để điều
chỉnh; nhập/xuất thư viện riêng; kiểm định theo chính sách của trung tâm; chia sẻ trong tổ chức theo chi nhánh hoặc toàn tổ
chức. Nội dung riêng không bao giờ hiện với tổ chức khác.

**Why this priority**: Trung tâm cần điều chỉnh theo thực tế; cần thiết để thương mại hóa (R5) nhưng sau P1.

**Independent Test**: Tổ chức A tạo mục riêng; người dùng tổ chức B không tìm thấy, không truy cập được bằng id (API và
tầng dữ liệu).

**Acceptance Scenarios**:

1. **Given** mục thư viện chung `G-COM.REQ.001-01 v2`, **When** chuyên gia chọn "Sao chép thành bản nháp", **Then** tạo mục
   riêng mã `ORG-…` ở Draft, ghi `derived_from = (G-COM.REQ.001-01, 2)`.
2. **Given** tệp tài liệu nội bộ vừa tải lên, **When** chưa quét xong hoặc quét không sạch, **Then** không mở/tải được.
3. **Given** tệp nhập thư viện riêng có 3 dòng lỗi, **When** xem trước, **Then** thấy dòng và lý do; dòng hợp lệ vào Draft,
   không vào Published.

---

### User Story 6 — Data contract cho AI và feature sau (Priority: P2)

004 và 010 gọi interface công khai của 003 để: tìm mục tiêu theo bộ lọc hồ sơ (không theo chẩn đoán), kiểm tra kỹ năng nền,
tìm hoạt động theo mục tiêu + sở thích + nhu cầu hỗ trợ + giáo cụ + bối cảnh, lấy nguồn chuyên môn và mức bằng chứng, lấy
phần giải thích có cấu trúc, và biết thông tin nào còn thiếu để đưa ra gợi ý.

**Why this priority**: Không có AI trong 003, nhưng contract phải ổn định trước 004/010.

**Independent Test**: Gọi contract với bộ lọc giả lập; mọi kết quả là phiên bản Published, cùng tenant hoặc thư viện chung,
mức bằng chứng được phép; mỗi kết quả kèm mã, phiên bản, nguồn.

**Acceptance Scenarios**:

1. **Given** mục Draft/Review Requested/Approved-chưa-công-bố/Deprecated/Archived, **When** gọi contract tìm kiếm cho AI,
   **Then** không có trong kết quả.
2. **Given** bộ lọc có sở thích "đồ vật" và nhu cầu "nhạy cảm âm thanh", **When** tìm hoạt động, **Then** loại hoạt động gắn
   "không phù hợp với nhạy cảm âm thanh" và ưu tiên hoạt động có điều chỉnh theo sở thích "đồ vật".
3. **Given** bộ lọc thiếu phương thức giao tiếp, **When** gọi "thông tin còn thiếu", **Then** trả danh sách trường còn thiếu
   có ảnh hưởng tới gợi ý.

---

### User Story 7 — Quản lý phân loại kỹ năng và danh mục dùng chung (Priority: P2)

Người quản lý thư viện hệ thống duy trì nhóm kỹ năng, kỹ năng, quan hệ kỹ năng nền, danh mục nhu cầu hỗ trợ, giáo cụ, bối
cảnh, lưu ý an toàn, thẻ thực hành dựa trên bằng chứng, bảng thuật ngữ; mã ổn định, không tái sử dụng.

**Why this priority**: Nền cho mọi mục khác, nhưng bộ khởi tạo nhỏ đủ cho P1.

**Independent Test**: Ngừng dùng một kỹ năng → không xóa, không cấp lại mã, mục tiêu liên quan nhận cảnh báo.

**Acceptance Scenarios**:

1. **Given** kỹ năng ngừng dùng, **When** tạo kỹ năng mới, **Then** không được dùng lại mã cũ.
2. **Given** danh mục nhu cầu hỗ trợ của 002 (7 nhóm), **When** gắn vào hoạt động, **Then** chỉ chọn được mã có trong danh mục.

---

### Edge Cases

- Mục Published bị phát hiện không an toàn: chuyển **Deprecated** ngay (không chờ bản thay thế), ẩn khỏi tìm kiếm và AI,
  hiện cảnh báo cho IEP đang tham chiếu (004 đọc sự kiện).
- Người kiểm định duy nhất của tổ chức cũng là người biên soạn: không duyệt được; cần người kiểm định khác hoặc dùng người
  kiểm định hệ thống theo chính sách.
- Hai người cùng sửa một bản Draft: lưu theo phiên bản bản ghi; người lưu sau nhận thông báo xung đột, không ghi đè.
- Mục tiêu tham chiếu hoạt động đã Deprecated: vẫn hiển thị trong lịch sử, đánh dấu, không gợi ý mới.
- Kỹ năng nền nằm ở thư viện riêng của tổ chức khác: không thể tham chiếu (kiểm tra ở tầng dữ liệu).
- Nguồn có giấy phép `OPEN-NC`, `PERMISSION`, `UNVERIFIED`: chỉ lưu trích dẫn; hệ thống cảnh báo nếu trường văn bản dán dài
  bất thường từ nguồn (người kiểm định xác nhận không sao chép).
- Xuất thư viện riêng có ô bắt đầu bằng `=`, `+`, `-`, `@`: chống chèn công thức (001/FR-039).
- Tìm kiếm với từ có dấu sai, phương ngữ ("lấy" / "đưa"): tìm không dấu + bảng từ đồng nghĩa do chuyên gia duyệt.
- Tổ chức tắt một mục thư viện chung: chỉ ẩn trong tổ chức đó, không ảnh hưởng tổ chức khác.
- Mục tiêu chỉ phù hợp trẻ có lời nói: điều kiện áp dụng ghi rõ phương thức giao tiếp tối thiểu; mặc định chấp nhận mọi
  phương thức (lời nói, cử chỉ, thẻ hình, thiết bị).

## Requirements *(mandatory)*

### Functional Requirements

#### A. Phân loại kỹ năng (MR FR-020, PB-003-01)

- **FR-001**: Thư viện PHẢI dùng 9 lĩnh vực phát triển đã chốt ở 002 (`COMMUNICATION`, `SOCIAL_INTERACTION`,
  `PLAY_ENGAGEMENT`, `SELF_CARE`, `MOTOR`, `LEARNING_SKILLS`, `EMOTION_REGULATION`, `ADAPTIVE`, `SENSORY`) làm cấp cao nhất;
  không tạo danh mục lĩnh vực thứ hai.
- **FR-002**: Cấp bậc PHẢI là: Lĩnh vực → **Nhóm kỹ năng** → **Kỹ năng** → **Mục tiêu** → **Hoạt động** (nhiều–nhiều với
  mục tiêu) → **Tiêu chí đo**. Mỗi kỹ năng có một lĩnh vực chính và 0..n lĩnh vực phụ.
- **FR-003**: Mỗi nhóm kỹ năng, kỹ năng, mục tiêu, hoạt động PHẢI có **mã ổn định, không mang nghĩa thứ tự phát triển,
  không tái sử dụng** (định dạng tham khảo: `COM.REQ`, `COM.REQ.001`, `G-COM.REQ.001-01`, `A-0007`; thư viện riêng thêm tiền
  tố `ORG-<mã tổ chức>`). Ngừng dùng → trạng thái, không xóa.
- **FR-004**: Quan hệ giữa kỹ năng PHẢI là **đồ thị có hướng không chu trình**: "A là kỹ năng nền của B", loại
  **REQUIRED** (thường cần trước) hoặc **SUPPORTIVE** (giúp học dễ hơn). Hệ thống từ chối lưu/gửi kiểm định khi tạo chu
  trình. Cạnh thuộc phiên bản của kỹ năng đích.
- **FR-005**: Kỹ năng nền là **gợi ý sư phạm, không phải cổng chặn**: contract trả cảnh báo, không chặn; không có điều kiện
  theo độ tuổi; "mức phát triển tham khảo" chỉ là văn bản gợi ý để lọc, không dùng để so sánh trẻ.
- **FR-006**: Thư viện KHÔNG ĐƯỢC có trường chẩn đoán, "độ tuổi chuẩn", "điểm chuẩn" hay gói nội dung theo chẩn đoán.
- **FR-007**: **Nhu cầu hỗ trợ** PHẢI dùng chung danh mục nhóm của 002 (`communication`, `sensory`, `behavior`, `motor`,
  `learning`, `daily_living`, `safety_health`) cộng danh mục thẻ chi tiết do chuyên gia duyệt (ví dụ "chưa có lời nói",
  "nhạy cảm âm thanh", "cần vận động"); mỗi hoạt động/mục tiêu gắn thẻ **phù hợp** hoặc **không phù hợp**.
- **FR-008**: **Điều kiện áp dụng** PHẢI có phần cấu trúc để lọc: kỹ năng cần có, phương thức giao tiếp tối thiểu (lời nói,
  cử chỉ, thẻ hình, thiết bị — mặc định "bất kỳ"), bối cảnh (trung tâm 1-1, nhóm, gia đình), thẻ nhu cầu hỗ trợ, cần chuyên
  gia chuyên ngành (không / OT / ngôn ngữ / hành vi); và phần văn bản "không áp dụng khi".

#### B. Thư viện mục tiêu (MR FR-021, PB-003-02)

- **FR-010**: Mỗi mục tiêu PHẢI có: mã; tên; mô tả theo cấu trúc **hành vi quan sát được + điều kiện + mức hỗ trợ mục tiêu +
  tiêu chí** (ABCD/SMART; thời hạn đặt ở IEP); lĩnh vực (suy từ kỹ năng); kỹ năng liên quan; kỹ năng nền; điều kiện áp dụng
  (FR-008); tiêu chí đo (FR-020 → FR-024); tiêu chí đạt; khái quát hóa và duy trì (tham số mặc định); phương pháp hỗ trợ
  + thẻ thực hành dựa trên bằng chứng; hoạt động đề xuất; giáo cụ; lưu ý an toàn; giới hạn sử dụng; nguồn tham khảo + mức
  bằng chứng; phiên bản; trạng thái kiểm định; người biên soạn, người kiểm định, ngày duyệt/công bố.
- **FR-011**: Mục tiêu trong thư viện là **mẫu có tham số** (giá trị mặc định do chuyên gia chốt, ví dụ ngưỡng, số buổi, số
  người/bối cảnh); giá trị cụ thể cho từng trẻ đặt ở IEP (004). 003 không chứa dữ liệu trẻ.
- **FR-012**: Hệ thống PHẢI kiểm tra tự động trước khi gửi kiểm định: đủ trường bắt buộc; hành vi không dùng động từ mơ hồ
  (danh sách do chuyên gia duyệt, ví dụ "hiểu", "biết"); tiêu chí tương thích loại chỉ số; ≥ 1 nguồn có nhóm giấy phép;
  có mức bằng chứng; lưu ý an toàn được điền (cho phép "không có lưu ý đặc biệt").
- **FR-013**: Mục tiêu giao tiếp PHẢI mặc định chấp nhận **mọi phương thức giao tiếp**; "Độc lập" nghĩa là độc lập bằng
  phương thức của trẻ.

#### C. Thư viện hoạt động (MR FR-022, PB-003-03)

- **FR-014**: Mỗi hoạt động PHẢI có: mã; tên; mục đích; mục tiêu/kỹ năng liên quan; giáo cụ (ưu tiên đồ dùng sẵn có tại
  Việt Nam) + thẻ giáo cụ; hướng dẫn thực hiện dạng **các bước đánh số, mỗi bước một hành động**; thời lượng tham khảo; cách
  điều chỉnh độ khó (dễ hơn/khó hơn); cách hỗ trợ theo thang mức hỗ trợ và cách giảm dần; điều chỉnh theo **nhóm sở thích**
  của 002 (đồ vật, hoạt động, nhân vật/chủ đề, giác quan); thẻ nhu cầu hỗ trợ phù hợp/không phù hợp; cách ghi nhận kết quả
  (liên kết loại chỉ số); bối cảnh (trung tâm 1-1, nhóm, gia đình — cờ "phù hợp tại nhà" kèm hướng dẫn ngắn cho gia đình);
  lưu ý an toàn (danh mục chuẩn + chi tiết); **điều kiện dừng** (dấu hiệu khó chịu, quá tải, đau, từ chối); nguồn + mức bằng
  chứng; phiên bản; người kiểm định.
- **FR-015**: Danh mục an toàn PHẢI gồm tối thiểu: hóc (vật nhỏ), nhiệt độ nước, vật sắc, té ngã, dị ứng thực phẩm, tiếng
  ồn, hỗ trợ thể chất (chỉ nhẹ, dừng khi trẻ chống cự), rời khỏi khu vực, quyền riêng tư (ảnh/video cần đồng ý 002), cần ý
  kiến y tế/chuyên ngành. Nội dung **cấm** ở mọi mục: hình phạt, cách ly/khóa phòng, ép buộc thể chất, rút bỏ nhu cầu cơ bản
  (ăn, uống, vệ sinh) làm hệ quả. Hệ thống chặn gửi kiểm định khi thiếu điều kiện dừng ở hoạt động có hỗ trợ thể chất,
  vận động hoặc cảm giác.
- **FR-016**: Lưu ý an toàn PHẢI hiển thị **trước** các bước khi mở hoạt động.

- **FR-018** *(D-44, D-45)*: Phạm vi nội dung R1: (a) mục tiêu liên quan hành vi thách thức chỉ ở dạng **kỹ năng thay thế
  tích cực** (xin nghỉ, xin giúp, từ chối phù hợp — bằng phương thức của trẻ), bắt buộc người kiểm định hành vi, không có
  quy trình giảm hành vi; (b) lĩnh vực cảm giác, vận động miệng, ăn uống chỉ gồm hướng dẫn **điều chỉnh môi trường** và mục
  tiêu trẻ tự yêu cầu điều chỉnh, gắn cờ "cần chuyên gia chuyên ngành", bắt buộc người kiểm định OT/ngôn ngữ; không có quy
  trình can thiệp chuyên sâu. Hệ thống chặn công bố mục gắn các cờ này khi thiếu quyết định của người kiểm định chuyên ngành.

#### D. Hệ thống đo lường (founder mục V-D; nghiên cứu mục 6)

- **FR-020**: Danh mục loại chỉ số PHẢI gồm: **tần suất** (số lần/thời gian), **thời lượng**, **số lần thực hiện** (đếm),
  **số cơ hội / tỷ lệ đúng trên cơ hội**, **tỷ lệ thực hiện độc lập**, **số bước hoàn thành** (phân tích nhiệm vụ), **mức
  hỗ trợ**, **độ trễ**, **khái quát hóa**, **duy trì**, **quan sát định tính**.
- **FR-021**: Thang **mức hỗ trợ** PHẢI có mã và thứ tự cố định (mặc định 5 mức đề xuất D-18: Độc lập · Gợi ý lời nói · Gợi
  ý cử chỉ/hình ảnh · Làm mẫu · Hỗ trợ thể chất); tổ chức đổi được tên hiển thị, ẩn mức, không đổi mã/thứ tự. Giá trị ghi
  nhận không phải mức hỗ trợ: "không có cơ hội", "chưa thử", "từ chối" — không tính vào tỷ lệ.
- **FR-022**: Mỗi mục tiêu PHẢI có **đúng một chỉ số chính** và tối đa một chỉ số phụ; tiêu chí đạt khai báo theo loại
  chỉ số (ngưỡng + đơn vị + số buổi + số người/bối cảnh khi cần). KHÔNG dùng một tỷ lệ % chung cho mọi kỹ năng; "%" chỉ hợp
  lệ với chỉ số tỷ lệ.
- **FR-023**: Chỉ số "tỷ lệ đúng" PHẢI khai báo số cơ hội tối thiểu mỗi buổi; chỉ số "số bước hoàn thành" PHẢI có danh sách
  bước; quan sát định tính không thay thế chỉ số định lượng.
- **FR-024**: Tiêu chí đạt chỉ là **gợi ý**: contract cho 005/007 trả định nghĩa chỉ số và tiêu chí; việc xác nhận "đạt" do
  chuyên gia ở 004.

#### E. Quản trị nội dung chuyên môn (MR FR-024, PB-003-05, D-09)

- **FR-030**: Mỗi phiên bản nội dung (kỹ năng, mục tiêu, hoạt động, tài liệu nội bộ) PHẢI có trạng thái: **Draft →
  Review Requested → Approved → Published → Deprecated → Archived**. Chuyển hợp lệ: Draft → Review Requested (người biên
  soạn, khi kiểm tra tự động đạt); Review Requested → Approved hoặc → Draft kèm góp ý bắt buộc (người kiểm định); Approved
  → Published (người quản lý thư viện); Published → Deprecated (người kiểm định hoặc quản lý thư viện, có lý do); Draft hoặc
  Deprecated → Archived. Deprecated không quay lại Published; muốn dùng lại → phiên bản mới.
- **FR-031**: Vai trò: **người biên soạn**, **người kiểm định**, **người kiểm định chuyên ngành** (OT, ngôn ngữ, hành vi —
  bắt buộc với mục gắn cờ chuyên ngành, hỗ trợ thể chất, vận động, cảm giác, hành vi thách thức), **người quản lý thư viện**
  (công bố, ngừng dùng, danh mục). Người biên soạn KHÔNG ĐƯỢC duyệt mục của chính mình khi chính sách kiểm định yêu cầu độc
  lập. Thư viện chung: **luôn** yêu cầu độc lập. Thư viện riêng: mặc định yêu cầu độc lập cho kỹ năng/mục tiêu/hoạt động;
  Chủ TT có thể cho phép tự công bố **chỉ cho tài liệu nội bộ**.
- **FR-032**: Kiểm định PHẢI theo checklist (cấu trúc; chuyên môn; bằng chứng; an toàn; tôn trọng trẻ; văn hóa–ngôn ngữ
  Việt Nam; bản quyền — không sao chép công cụ/chương trình thương mại; không ngôn ngữ chẩn đoán); mỗi quyết định ghi kết
  luận, lý do, người, thời điểm.
- **FR-033**: Bản Approved và Published PHẢI **bất biến**; mọi thay đổi, kể cả chính tả, tạo phiên bản mới ở Draft, đánh dấu
  **nhỏ** (diễn đạt) hoặc **lớn** (hành vi, tiêu chí, an toàn, kỹ năng nền). Mỗi mã có tối đa **một phiên bản Published hiện
  hành**; khi phiên bản mới được công bố, bản cũ tự chuyển Deprecated (lý do "được thay thế").
- **FR-034**: Thay đổi thư viện KHÔNG ĐƯỢC tự thay đổi IEP đang áp dụng. 003 PHẢI phát sự kiện "phiên bản mới (nhỏ/lớn)" và
  "ngừng dùng (lý do)" để 004 hiện cảnh báo cho chuyên gia, chuyên gia quyết định chuyển hay giữ.
- **FR-035**: PHẢI có **lịch sử phiên bản** xem được (ai, khi nào, trạng thái, lý do, so sánh hai phiên bản theo trường) và
  audit append-only cho mọi chuyển trạng thái, công bố, ngừng dùng, thay đổi danh mục (Hiến chương IX).
- **FR-036**: Giáo viên PHẢI gửi được **phản hồi thực địa** trên một mục ("khó áp dụng", "không an toàn", "gợi ý điều chỉnh")
  vào hàng chờ của người kiểm định; phản hồi không chứa dữ liệu trẻ (cảnh báo khi nhập).

#### F. Thư viện riêng của trung tâm (MR FR-023, PB-003-04)

- **FR-040**: Tổ chức PHẢI tạo được kỹ năng, mục tiêu, hoạt động riêng và **tài liệu nội bộ** (tệp đính kèm có tiêu đề, mô
  tả, liên kết tới mục); tệp đi qua quét mã độc của nền tảng, chỉ tệp **clean** mới mở/tải được.
- **FR-041**: Người có quyền PHẢI **sao chép một mục thư viện chung thành bản nháp riêng** (mã `ORG-…`, ghi nguồn gốc mã +
  phiên bản), điều chỉnh rồi kiểm định theo chính sách tổ chức.
- **FR-042**: Phạm vi chia sẻ thư viện riêng: **toàn tổ chức** hoặc **một số chi nhánh**; quyền xem/biên soạn/kiểm định/công
  bố theo vai trò và phạm vi chi nhánh. KHÔNG chia sẻ giữa các tổ chức (tenant isolation ở API và tầng dữ liệu).
- **FR-043**: **Nhập/xuất** thư viện riêng bằng bảng tính (CSV/XLSX) và JSON có cấu trúc: tệp được quét; xem trước lỗi theo
  dòng; dòng hợp lệ vào **Draft** (không bao giờ vào thẳng Published); xuất có chống chèn công thức, ghi nhật ký; xuất gồm
  mã, phiên bản, trạng thái, nguồn.
- **FR-044**: Tổ chức PHẢI **ẩn** được mục thư viện chung không dùng tại trung tâm (chỉ trong tổ chức đó).

#### G. Tìm kiếm và trải nghiệm (MR FR-025, founder mục VII)

- **FR-050**: Tìm kiếm PHẢI hỗ trợ tiếng Việt **không phân biệt dấu và hoa thường**, theo tên, mô tả, mã, giáo cụ; từ đồng
  nghĩa theo bảng thuật ngữ do chuyên gia duyệt; trả kết quả khi gõ ≥ 2 ký tự.
- **FR-051**: Bộ lọc PHẢI gồm: lĩnh vực, nhóm kỹ năng, kỹ năng, kỹ năng nền, loại mục (mục tiêu/hoạt động/tài liệu), nhu cầu
  hỗ trợ, nhóm sở thích, giáo cụ, bối cảnh (có "phù hợp tại nhà"), phương thức giao tiếp, thời lượng, mức bằng chứng, nguồn
  thư viện (chung/riêng), và — cho người biên soạn/kiểm định — trạng thái kiểm định.
- **FR-052**: Người dùng không có vai trò biên soạn/kiểm định chỉ thấy phiên bản **Published**. Người biên soạn/kiểm định thấy
  thêm bản của mình hoặc bản được giao kiểm định.
- **FR-053**: Trang hoạt động PHẢI dễ đọc cho giáo viên trên điện thoại (360 px): các bước ngắn, ngôn ngữ đơn giản, không thuật
  ngữ kỹ thuật/mã nội bộ trên giao diện chính (mã hiển thị phụ cho chuyên gia), nhãn trạng thái kiểm định và nguồn luôn
  thấy được.
- **FR-054**: Trang mục tiêu PHẢI hiển thị đủ thông tin chuyên môn cho chuyên gia (FR-010), liên kết tới kỹ năng nền, kỹ năng kế
  tiếp và hoạt động liên quan.
- **FR-055**: Từ một mục, người có quyền PHẢI: tạo mục riêng mới, **sao chép thành bản nháp**, xem **lịch sử phiên bản**, gửi
  phản hồi thực địa. Không có thư mục lồng nhau, không quy trình phê duyệt nhiều tầng ngoài FR-030.
- **FR-056**: Mọi màn hình có trạng thái tải, rỗng, lỗi rõ ràng; hỗ trợ 360 px và 1280 px; đạt kiểm tra trợ năng tự động.

#### H. Nguồn tham khảo, bằng chứng và giấy phép (Hiến chương IV; nghiên cứu mục 1.1, 11.10)

- **FR-057**: Mỗi nguồn PHẢI lưu: loại (bài báo, hướng dẫn, văn bản pháp quy, khái niệm/phương pháp), trích dẫn đầy đủ, URL/DOI,
  **nhóm giấy phép** (public domain · mở cho phép thương mại · chỉ phi thương mại · cần xin phép · chỉ tham khảo/trích dẫn ·
  chưa xác minh), ngày kiểm. Nguồn không thuộc nhóm "public domain" hoặc "mở cho phép thương mại" chỉ được trích dẫn.
- **FR-058**: Mức bằng chứng PHẢI theo thang A–D (A: thực hành trong danh mục bằng chứng và phù hợp kết cục; B: có nghiên cứu
  nhưng hạn chế; C: đồng thuận chuyên gia/điều chỉnh văn hóa; D: kinh nghiệm nội bộ chưa kiểm chứng — chỉ thư viện riêng),
  hiển thị nhãn tương ứng; mỗi mục ghi **giới hạn sử dụng**.
- **FR-059**: Thư viện PHẢI phân biệt bằng thẻ: **phương pháp/khung lý thuyết** (ví dụ ABA, Verbal Behavior, NDBI, AAC), **thực
  hành tập trung** (thẻ thực hành dựa trên bằng chứng, nguồn chính Hume et al. 2021, CC BY 4.0), **chương trình can thiệp toàn
  diện** (ví dụ ESDM, TEACCH, WHO CST — chỉ tham chiếu, không tái tạo, không gắn nhãn "theo chương trình X"), **công cụ đánh
  giá** (VB-MAPP, ABLLS-R, PEP-3 — không chứa mục test, không ánh xạ mã), **hướng dẫn lâm sàng** (NICE — chỉ trích dẫn).
- **FR-060**: KHÔNG ĐƯỢC sao chép nội dung, danh mục, thứ tự, mã, cấu trúc lĩnh vực × cấp, biểu mẫu, tiêu chí chấm của S-Edu,
  Luca, ABLLS-R, VB-MAPP, ESDM Curriculum Checklist, PEP-3, PECS, TEACCH hay chương trình thương mại khác. Người biên soạn xác
  nhận **cam kết biên soạn độc lập** khi gửi kiểm định lần đầu.

#### I. Data contract cho AI và feature sau (founder mục V-G; Hiến chương III, IV)

- **FR-061**: 003 PHẢI cung cấp interface công khai (chỉ đọc) cho 004/010: (a) tìm mục tiêu theo bộ lọc; (b) kỹ năng nền của
  kỹ năng/mục tiêu và trạng thái "đã đạt/chưa có dữ liệu" khi được truyền danh sách kỹ năng đã đạt; (c) tìm hoạt động theo mục
  tiêu, nhóm sở thích, thẻ nhu cầu hỗ trợ, giáo cụ, bối cảnh, phương thức giao tiếp; (d) nguồn + mức bằng chứng + giới hạn của
  mục; (e) **phần giải thích có cấu trúc** cho một gợi ý (vì sao khớp: kỹ năng nền, điều kiện áp dụng, sở thích, nhu cầu hỗ
  trợ; mã, phiên bản, nguồn); (f) **thông tin còn thiếu** — trường đầu vào còn trống làm giảm độ tin cậy của gợi ý; (g) lấy
  đúng một phiên bản theo `(mã, phiên bản)` cho IEP; (h) đăng ký nhận sự kiện phiên bản/ngừng dùng (FR-034).
- **FR-062**: Đầu vào của contract là **thuộc tính hồ sơ đã khái quát** (mã kỹ năng đã đạt, mức hỗ trợ hiện tại, phương thức
  giao tiếp, nhóm sở thích, thẻ nhu cầu hỗ trợ, bối cảnh, giáo cụ có sẵn) — **không** nhận định danh trẻ, tên, chẩn đoán; chẩn
  đoán không là khóa tìm kiếm hay đặc trưng xếp hạng.
- **FR-063**: Contract cho AI PHẢI chỉ trả phiên bản **Published** (hoặc đúng phiên bản IEP tham chiếu khi giải thích IEP), của
  thư viện chung hoặc thư viện riêng **của chính tổ chức**, mức bằng chứng **A–C**; lọc ở tầng dữ liệu, không chỉ ở lớp gọi.
- **FR-064**: Khi không có nội dung phù hợp, contract trả kết quả rỗng có lý do ("chưa có nội dung đã công bố phù hợp"); 003
  không tự tạo nội dung. AI không ghi vào thư viện trong 003; nếu sau này cho phép AI soạn nháp, bản nháp mang nhãn nguồn "AI
  đề xuất", vào Draft và đi đủ quy trình FR-030.
- **FR-065**: Mỗi kết quả contract PHẢI kèm mã, phiên bản, tên, nguồn, mức bằng chứng, trạng thái, **điều kiện áp dụng, lưu ý an
  toàn, điều kiện dừng và giới hạn**; kết quả không trỏ tới mục cụ thể thì không được dùng để hiển thị gợi ý.
- **FR-066** *(founder 2026-12-08 mục IV)*: Contract PHẢI phân biệt **thiếu dữ liệu** với **không phù hợp**: mục chỉ bị loại khi
  có thẻ "không phù hợp" khớp bộ lọc; khi bộ lọc thiếu thông tin mà điều kiện áp dụng cần, mục được trả với trạng thái "chưa đủ
  dữ liệu" kèm danh sách trường thiếu. Contract hỗ trợ tìm theo kỹ năng cần dạy, mục tiêu, kỹ năng nền, nhu cầu hỗ trợ, sở thích
  và giáo cụ.
- **FR-067** *(founder 2026-12-08 mục IV)*: Nội dung mức D không là bằng chứng chuyên môn và không là nguồn kiến thức cho AI; nếu
  chuyên gia tự chọn mục tiêu/hoạt động mức D của tổ chức vào IEP, **dữ liệu quan sát đã xác nhận** của trẻ trên mục đó vẫn được
  004/007/010 dùng để đánh giá tiến bộ. Bản Deprecated chỉ được đọc để hiển thị IEP đã tham chiếu, không dùng cho đề xuất mới.

#### J. Nội dung mẫu, dữ liệu giả lập và an toàn

- **FR-070**: PHẢI có bộ **nội dung khởi tạo mẫu** (tối thiểu 15 mục của `003-sample-content-draft.md`, phủ 9 lĩnh vực) ở
  trạng thái **Draft**, nhãn "Mẫu — chưa kiểm định, không dùng cho trẻ thật"; dùng để thử quy trình kiểm định với chuyên gia 7
  chi nhánh. Nội dung chính thức do chuyên gia biên soạn (D-09) — không do AI. Mỗi mục mẫu thể hiện: kỹ năng, kỹ năng nền, mục
  tiêu, hoạt động, cách thực hiện, tiêu chí đo, điều kiện áp dụng, cách điều chỉnh, lưu ý an toàn, nguồn, trạng thái kiểm định,
  phiên bản. Hệ thống KHÔNG tự chuyển mục mẫu khỏi Draft; chỉ chuyên gia thật làm việc đó (T058).
- **FR-073** *(founder 2026-12-08 mục V)*: Dữ liệu dùng để **kiểm thử quy trình công bố** là nội dung giả lập tách biệt: cờ
  `is_test_fixture`, mã tiền tố `TEST-`, tiêu đề bắt đầu "[KIỂM THỬ]", chỉ tạo trong tổ chức/test giả lập; seed bị chặn ở
  production; không bao giờ trộn với 15 mục mẫu chuyên môn hay hiển thị như nội dung chuyên môn thực tế.
- **FR-071**: Danh mục dùng chung (nhóm kỹ năng, thẻ nhu cầu hỗ trợ, giáo cụ, bối cảnh, an toàn, thẻ thực hành, bảng thuật ngữ,
  động từ mơ hồ) PHẢI có trạng thái và phiên bản như nội dung; thay đổi danh mục có audit.
- **FR-072**: Thư viện, nhật ký, phản hồi thực địa KHÔNG ĐƯỢC chứa dữ liệu trẻ; trường văn bản tự do có cảnh báo không nhập tên
  trẻ.

### Ma trận quyền 003 (mặc định — chi tiết hóa ở plan)

| Vai trò | Thư viện chung | Thư viện riêng tổ chức |
|---|---|---|
| Giáo viên | Xem Published; gửi phản hồi | Xem Published trong phạm vi chi nhánh; phản hồi |
| Chuyên gia | Xem Published; sao chép thành nháp riêng | Xem; biên soạn khi được giao vai trò biên soạn |
| Người biên soạn (vai trò được giao) | — | Tạo/sửa Draft, gửi kiểm định |
| Người kiểm định (vai trò được giao) | — | Duyệt/trả về mục không phải của mình |
| Chủ TT / quản lý thư viện tổ chức | Ẩn mục trong tổ chức | Công bố, ngừng dùng, chính sách kiểm định, nhập/xuất, phạm vi chia sẻ |
| QL chi nhánh | Xem | Như Chủ TT trong phạm vi chi nhánh được chia sẻ (không đổi chính sách) |
| Hành chính, Phụ huynh | Không truy cập trong 003 | Không truy cập |
| Biên soạn / kiểm định / quản lý thư viện hệ thống (vai trò nền tảng, gán cho người cụ thể) | Toàn quyền theo vai trò, luôn kiểm định độc lập | Không truy cập |

### Key Entities *(include if feature involves data)*

- **Lĩnh vực phát triển** (từ 002, chỉ tham chiếu).
- **Nhóm kỹ năng**: mã, tên, lĩnh vực, trạng thái.
- **Kỹ năng** (có phiên bản): mã, tên, mô tả, lĩnh vực chính/phụ, mức phát triển tham khảo, nguồn, trạng thái.
- **Quan hệ kỹ năng nền**: kỹ năng nền → kỹ năng đích (phiên bản), loại REQUIRED/SUPPORTIVE.
- **Mục tiêu mẫu** (có phiên bản): các trường FR-010.
- **Hoạt động** (có phiên bản): các trường FR-014; liên kết nhiều–nhiều với mục tiêu.
- **Định nghĩa chỉ số / tiêu chí đạt**: loại chỉ số, tham số, ngưỡng, số buổi, khái quát hóa, duy trì.
- **Thang mức hỗ trợ**: mã cố định, thứ tự, tên hiển thị theo tổ chức.
- **Nguồn tham khảo**: loại, trích dẫn, URL/DOI, nhóm giấy phép, ngày kiểm; **mức bằng chứng** theo mục.
- **Thẻ**: thực hành dựa trên bằng chứng, phương pháp, nhu cầu hỗ trợ, giáo cụ, bối cảnh, an toàn, sở thích (nhóm 002).
- **Quyết định kiểm định**: phiên bản, người, kết luận, lý do, checklist, thời điểm.
- **Tài liệu nội bộ**: tiêu đề, mô tả, tệp (qua quét), liên kết mục, phạm vi chia sẻ.
- **Chính sách kiểm định của tổ chức**, **mục thư viện chung bị ẩn trong tổ chức**, **phản hồi thực địa**, **lô nhập thư viện**.

### Data Contracts (mức khái niệm)

| Contract | Đầu vào | Đầu ra | Quy tắc |
|---|---|---|---|
| Tìm mục tiêu (004, 010) | tenant; bộ lọc FR-062 | danh sách mục tiêu Published (mã, phiên bản, tên, lĩnh vực, kỹ năng nền, điều kiện, chỉ số chính, nguồn, mức bằng chứng) | Chỉ A–C cho AI; không chẩn đoán |
| Kỹ năng nền | mã kỹ năng/mục tiêu; danh sách kỹ năng đã đạt (tùy chọn) | cạnh REQUIRED/SUPPORTIVE + trạng thái đạt/chưa có dữ liệu | Cảnh báo, không chặn |
| Tìm hoạt động | mục tiêu; nhóm sở thích; thẻ nhu cầu hỗ trợ; giáo cụ; bối cảnh; phương thức giao tiếp | hoạt động Published + điều chỉnh khớp sở thích/nhu cầu | Loại hoạt động "không phù hợp" |
| Giải thích gợi ý | mục + bộ lọc | lý do khớp có cấu trúc + nguồn + giới hạn | Không suy diễn lâm sàng |
| Thông tin còn thiếu | bộ lọc | trường thiếu + ảnh hưởng | — |
| Lấy phiên bản cho IEP | (mã, phiên bản) | nội dung bất biến của phiên bản | Kể cả khi đã Deprecated (có cờ) |
| Định nghĩa chỉ số (005, 007) | mục tiêu (mã, phiên bản) | loại chỉ số chính/phụ, tham số, tiêu chí đạt, giá trị đặc biệt | "Không có cơ hội" ≠ 0 |
| Sự kiện thư viện | — | phiên bản mới (nhỏ/lớn), ngừng dùng | 004 cảnh báo IEP, không tự đổi |
| Danh mục từ 002 | — | 9 lĩnh vực; nhóm sở thích; nhóm nhu cầu hỗ trợ | 003 chỉ đọc |

### Test Cases (tối thiểu, chi tiết hóa ở `/speckit-tasks`)

- TC-01 Tìm không dấu trả đúng mục Published; không trả Draft/Review Requested/Approved/Deprecated/Archived cho giáo viên.
- TC-02 Người biên soạn không duyệt được mục của mình (giao diện, API, tầng dữ liệu).
- TC-03 Sửa mục Published tạo phiên bản mới; công bố bản mới chuyển bản cũ Deprecated; IEP giả lập tham chiếu bản cũ vẫn lấy đúng nội dung.
- TC-04 Chu trình kỹ năng nền bị từ chối.
- TC-05 Tiêu chí không tương thích loại chỉ số bị từ chối; mỗi mục tiêu đúng một chỉ số chính.
- TC-06 Thư viện riêng tổ chức A không đọc được từ tổ chức B (API, contract AI, tầng dữ liệu; thử bằng id).
- TC-07 Contract AI chỉ trả Published + A–C + đúng tenant; bộ lọc chẩn đoán không tồn tại.
- TC-08 Tài liệu nội bộ chưa quét sạch không mở/tải được.
- TC-09 Nhập thư viện riêng: dòng hợp lệ vào Draft, dòng lỗi có lý do, không có dòng nào vào Published; xuất chống chèn công thức.
- TC-10 Ngừng dùng khẩn cấp ẩn mục khỏi tìm kiếm và contract AI, phát sự kiện.
- TC-11 Hoạt động có hỗ trợ thể chất thiếu điều kiện dừng bị chặn gửi kiểm định; lưu ý an toàn hiển thị trước các bước.
- TC-12 Đưa 15 mục mẫu qua đủ vòng đời; lịch sử phiên bản và audit đầy đủ.
- TC-13 Trợ năng và 360 px cho tìm kiếm, trang hoạt động, trang mục tiêu, màn hình biên soạn/kiểm định.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Giáo viên tìm và mở được hoạt động phù hợp cho một tình huống mô tả trước trong **≤ 60 giây** trên điện thoại, ở
  ≥ 80% lượt thử (kiểm chứng với nhân sự 7 chi nhánh, dữ liệu giả lập).
- **SC-002**: Sau khi đọc trang hoạt động, ≥ 80% giáo viên thử nêu đúng các bước, cách hỗ trợ và cách ghi kết quả mà không cần hỏi
  thêm.
- **SC-003**: Kết quả tìm kiếm hiển thị trong **≤ 1 giây** (trung vị) với thư viện 2.000 mục trên mạng di động 4G mô phỏng.
- **SC-004**: **100%** mục do contract AI trả về là phiên bản Published, mức bằng chứng A–C, đúng tenant (kiểm bằng test tự động).
- **SC-005**: **0** trường hợp đọc được nội dung riêng của tổ chức khác trong bộ test tenant isolation.
- **SC-006**: **100%** mục Published có nguồn với nhóm giấy phép, mức bằng chứng, giới hạn, người kiểm định khác người biên soạn
  (thư viện chung).
- **SC-007**: 15 mục mẫu đi hết vòng Draft → Published với chuyên gia thật (dữ liệu giả lập), ghi lại thời gian kiểm định trung
  bình mỗi mục để ước tính nguồn lực D-09.
- **SC-008**: Thay đổi thư viện làm thay đổi **0** IEP đang áp dụng (test contract với IEP giả lập).

## Dependencies

- 001: tenant, vai trò/quyền theo phạm vi, audit, khung xuất, kho tệp + quét mã độc.
- 002: 9 lĩnh vực phát triển, nhóm sở thích, nhóm nhu cầu hỗ trợ (chỉ đọc).
- D-09 (người biên soạn/kiểm định) — cần cho nội dung chính thức, không chặn xây hệ thống.
- D-18 (thang mức hỗ trợ) — 003 dùng mặc định cấu hình được; founder chốt trước 004.
- Pháp lý (Q9 nghiên cứu): ranh giới bản quyền, điều kiện CC BY-SA — trước khi thương mại hóa, không chặn phát triển.

## Out of Scope (thuộc feature khác hoặc giai đoạn sau)

- Lập IEP, chọn mục tiêu cho trẻ, xác nhận đạt mục tiêu (004); ghi nhận buổi học (005); phân tích tiến bộ (007).
- AI đề xuất, truy xuất ngữ nghĩa/vector, AI soạn nháp nội dung (010, R4).
- Cổng phụ huynh và hướng dẫn tại nhà cho phụ huynh (009) — 003 chỉ lưu trường "hướng dẫn ngắn cho gia đình".
- Chia sẻ nội dung giữa các tổ chức, chợ nội dung, đưa nội dung tổ chức lên thư viện chung.
- Quy trình giảm hành vi thách thức (FBA, dập tắt) và can thiệp chuyên sâu cảm giác/vận động miệng/ăn uống.
- Đánh giá đầu vào/công cụ đánh giá chuẩn hóa.

## Definition of Done

1. Mọi FR có test tương ứng; TC-01 → TC-13 đạt bằng chạy thật.
2. Bộ tenant isolation phủ mọi bảng mới của 003.
3. Contract cho 004/010 có tài liệu và test hợp đồng.
4. 15 mục mẫu đã nạp ở Draft với nhãn "Mẫu — chưa kiểm định".
5. Ảnh chụp giao diện thực tế (360 px, 1280 px) cho tìm kiếm, hoạt động, mục tiêu, biên soạn, kiểm định, lịch sử phiên bản.
6. Hồi quy 001 + 002 đạt; CI xanh.
7. Không có nội dung sao chép từ công cụ/chương trình thương mại (checklist kiểm định + rà soát).

## Assumptions

- Thư viện chung toàn hệ thống do vai trò nền tảng quản lý, người được gán là chuyên gia do founder chỉ định (có thể là chuyên
  gia của 7 chi nhánh); nội dung tổ chức không tự động lên thư viện chung.
- Quy mô ban đầu: ~40 nhóm kỹ năng, 150–250 kỹ năng, 100–150 mục tiêu, 80–120 hoạt động; thiết kế cho ≥ 2.000 mục.
- Mức bằng chứng D chỉ dùng cho thư viện riêng và không vào contract AI.
- Tham số tiêu chí đạt mặc định (ngưỡng, số buổi, số cơ hội tối thiểu) do chuyên gia chốt; hệ thống không cố định giá trị.
- Bảng thuật ngữ tiếng Việt (gợi ý/nhắc, tên 5 mức, tên thực hành) do chuyên gia duyệt; trước khi duyệt dùng tên tạm có nhãn.
- Không gọi API trả phí; không dùng dữ liệu trẻ thật; tìm kiếm dùng khả năng có sẵn của cơ sở dữ liệu hiện tại (chi tiết ở plan).
