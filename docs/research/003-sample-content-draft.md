# Bộ nội dung mẫu Feature 003 — bản nháp để chuyên gia chi nhánh kiểm tra

| Thuộc tính | Giá trị |
|---|---|
| Tài liệu đi kèm | `docs/research/003-education-library-research.md` (bản 2) — mục 11 (13 nội dung), mục 12 (cách dùng theo hồ sơ) |
| Ngày | 2026-12-03 |
| Người soạn | Agent nghiên cứu AI (biên soạn độc lập, không chép công cụ/chương trình thương mại) |
| Số mục | 15 (S01–S15), phủ đủ 9 mã `DevelopmentDomain` của 002 |
| Trạng thái mọi mục | **Draft — chưa kiểm định, không dùng cho trẻ thật** |

> ⚠️ **Cảnh báo.** Mọi mục dưới đây là **Draft — chưa kiểm định, không dùng cho trẻ thật**. Chỉ dùng để: (1) chuyên
> gia góp ý cấu trúc và nội dung; (2) làm dữ liệu giả lập/demo, phải gắn nhãn giả lập (Hiến chương XI). Con số
> trong tiêu chí (80%, 3 buổi, 5 giây…) là **giá trị minh họa**, chưa được chuyên gia chốt (câu hỏi Q4). AI **không**
> được truy xuất các mục này (chỉ `Approved` mới được truy xuất — mục 11.13 tài liệu chính).

## Cách góp ý

1. Mỗi mục là một bảng 3 cột: **Trường** · **Nội dung nháp** · **Góp ý chuyên gia**. Ghi góp ý vào cột thứ ba
   (hoặc để trống nếu đồng ý). Có thể ghi "Đồng ý", "Sửa: …", "Bỏ", "Cần nhà trị liệu xem".
2. Cuối mỗi mục có ô **Kết luận kiểm định**: chọn một trong *Đề nghị duyệt* · *Yêu cầu sửa* · *Từ chối* và ghi lý
   do. Kết luận chỉ có giá trị khi người kiểm định **không phải** tác giả (D-09).
3. Mục gắn cờ 🔶 **bắt buộc** có người kiểm định chuyên ngành (nhà trị liệu hoạt động — OT, nhà trị liệu ngôn ngữ —
   SLP, hoặc chuyên gia hành vi) trước khi được duyệt.
4. Checklist 8 điểm dùng chung cho mọi mục (mục 9.2 tài liệu chính): cấu trúc · chuyên môn · bằng chứng · an toàn ·
   tôn trọng trẻ · văn hóa–ngôn ngữ VN · bản quyền · không chẩn đoán.

## Quy ước chung cho mọi mục

- **Mã lĩnh vực** dùng đúng mã đã chốt ở `specs/002-student-profile/data-model.md` (bảng `development_domains`):
  `COMMUNICATION`, `SOCIAL_INTERACTION`, `PLAY_ENGAGEMENT`, `SELF_CARE`, `MOTOR`, `LEARNING_SKILLS`,
  `EMOTION_REGULATION`, `ADAPTIVE`, `SENSORY`.
- **Mã kỹ năng/mục tiêu/hoạt động** là mã minh họa (định dạng mục 3.2 tài liệu chính), chưa cấp chính thức.
- **Mức hỗ trợ** theo thang D-18 đề xuất (chưa duyệt): `INDEPENDENT` Độc lập · `VERBAL` Gợi ý lời nói · `GESTURE_VISUAL`
  Gợi ý cử chỉ/hình ảnh · `MODEL` Làm mẫu · `PHYSICAL` Hỗ trợ thể chất (mục 11.6).
- **Phương thức giao tiếp**: "bằng phương thức bất kỳ" = lời nói, âm gần đúng, cử chỉ, thẻ hình/ảnh thật, thiết bị.
- **Thẻ EBP** là mã nội bộ (mục 1.3 tài liệu chính). Nguồn danh mục: Hume et al. (2021), J Autism Dev Disord,
  doi:10.1007/s10803-020-04844-2 — giấy phép CC BY 4.0 (mục 1.1, dòng 6). Mức bằng chứng theo thang mục 11.10.
- **Không** có trường chẩn đoán trong bất kỳ mục nào; "điều kiện áp dụng" mô tả **kỹ năng/nhu cầu hỗ trợ**, không mô tả
  chẩn đoán.
- **An toàn chung** (áp dụng cho mọi mục, không nhắc lại): người lớn giám sát liên tục; không dùng vật có kích thước
  nhỏ hơn khoảng 3 cm với trẻ còn cho đồ vào miệng; dừng hoạt động khi trẻ có dấu hiệu quá tải/đau/sợ; không dùng
  hình phạt, cách ly, ép buộc thể chất; hỏi gia đình về dị ứng trước khi dùng đồ ăn.

## Phân biệt nội dung mẫu và dữ liệu kiểm thử

- 15 mục dưới đây là **nội dung chuyên môn mẫu** (cờ `is_sample`), luôn ở **Draft** cho tới khi chuyên gia thật kiểm định (T058).
  Hệ thống và agent không tự chuyển trạng thái.
- Việc kiểm thử tự động quy trình Draft → Published dùng **dữ liệu kiểm thử riêng** (cờ `is_test_fixture`, mã `TEST-`, tiêu đề
  "[KIỂM THỬ]") — không phải nội dung chuyên môn, không nằm trong tài liệu này (spec FR-073).

## Bảng tổng hợp

| ID | Lĩnh vực chính (phụ) | Kỹ năng | Hoạt động | Chỉ số chính | Cờ chuyên ngành |
|---|---|---|---|---|---|
| S01 | `COMMUNICATION` (`SOCIAL_INTERACTION`) | Yêu cầu đồ vật ưa thích | Trong tầm nhìn, ngoài tầm với | `TRIAL_PERCENT` | — |
| S02 | `COMMUNICATION` (`LEARNING_SKILLS`) | Làm theo chỉ dẫn 1 bước trong sinh hoạt | Việc nhỏ quanh nhà/lớp | `TRIAL_PERCENT` | — |
| S03 | `SOCIAL_INTERACTION` | Đáp lại khi được gọi tên | Gọi tên – có điều thú vị | `LATENCY` | — |
| S04 | `SOCIAL_INTERACTION` (`COMMUNICATION`) | Nhìn theo hướng người lớn chỉ (đáp ứng chú ý chung) | Tìm đồ quanh phòng | `TRIAL_PERCENT` | — |
| S05 | `PLAY_ENGAGEMENT` (`SOCIAL_INTERACTION`) | Luân phiên đơn giản với người lớn | Lăn bóng qua lại | `FREQUENCY` | — |
| S06 | `PLAY_ENGAGEMENT` (`COMMUNICATION`) | Chơi giả vờ một bước với đồ vật | Cho búp bê/thú bông ăn | `FREQUENCY` | — |
| S07 | `SELF_CARE` (`ADAPTIVE`) | Rửa tay theo các bước | Rửa tay với bảng hình | `TASK_ANALYSIS` | — |
| S08 | `SELF_CARE` (`MOTOR`) | Cởi và cất dép/giày khi vào lớp hoặc vào nhà | Góc để dép | `TASK_ANALYSIS` | — |
| S09 | `MOTOR` (`PLAY_ENGAGEMENT`) | Ném bóng mềm vào thùng | Ném bóng vào thùng | `TRIAL_PERCENT` | 🔶 OT |
| S10 | `MOTOR` (`LEARNING_SKILLS`) | Bỏ vật vào hộp có lỗ / xâu hạt to | Hộp thả đồ, xâu hạt to | `TRIAL_PERCENT` | 🔶 OT |
| S11 | `LEARNING_SKILLS` (`SOCIAL_INTERACTION`) | Bắt chước hành động với đồ vật | Làm theo cô | `TRIAL_PERCENT` | — |
| S12 | `LEARNING_SKILLS` | Ghép cặp ảnh giống nhau | Ghép ảnh người thân/đồ quen | `TRIAL_PERCENT` | — |
| S13 | `EMOTION_REGULATION` (`COMMUNICATION`) | Xin nghỉ bằng thẻ hoặc lời khi cần | Thẻ nghỉ | `FREQUENCY` | 🔶 hành vi |
| S14 | `ADAPTIVE` (`EMOTION_REGULATION`) | Chuyển tiếp giữa hoạt động theo lịch trình hình ảnh | Lịch trình hình ảnh và báo trước | `LATENCY` | — |
| S15 | `SENSORY` (`EMOTION_REGULATION`, `COMMUNICATION`) | Yêu cầu điều chỉnh môi trường khi khó chịu với âm thanh | Thẻ "ồn quá" và góc yên tĩnh | `FREQUENCY` | 🔶 OT |

Đồ thị kỹ năng nền minh họa cho 15 mục: xem mục 11.2 tài liệu chính.

---

## S01 — Yêu cầu đồ vật ưa thích · **Draft — chưa kiểm định, không dùng cho trẻ thật**

| Trường | Nội dung nháp | Góp ý chuyên gia |
|---|---|---|
| Mã | Kỹ năng `COM.REQ.001` · Mục tiêu `G-COM.REQ.001-01` v1 · Hoạt động `A-0001` v1 | |
| Trạng thái kiểm định · phiên bản | **Draft · v1** — mẫu, chưa được chuyên gia thật kiểm định; không dùng cho trẻ thật | |
| Lĩnh vực | Chính `COMMUNICATION`; phụ `SOCIAL_INTERACTION` | |
| Kỹ năng nền | Thể hiện ưa thích đồ vật (với lấy, nhìn lâu, vui khi nhận) — `PLY.EXP.001`; hướng chú ý tới người lớn vài giây — `SOC.RSP.002` | |
| Mục tiêu (ABCD) | *Khi* đồ vật/hoạt động trẻ thích ở trong tầm nhìn nhưng ngoài tầm với, *trẻ* yêu cầu bằng phương thức bất kỳ, hướng về người lớn, *với mức hỗ trợ* `GESTURE_VISUAL` trở xuống, *đạt* ≥ 80% cơ hội trong 3 buổi liên tiếp, với ≥ 2 người lớn | |
| Chỉ số | Chính `TRIAL_PERCENT`; phụ `PROMPT_LEVEL`. Tối thiểu 5 cơ hội/buổi để tính % | |
| Khái quát / duy trì | Ở nhà khi ăn nhẹ hoặc chơi; kiểm tra lại sau 2 tuần không dạy trực tiếp | |
| Hoạt động — vật liệu | 3–5 đồ vật/đồ ăn nhẹ trẻ thích (theo hồ sơ sở thích), hộp trong suốt có nắp hoặc kệ cao | |
| Hoạt động — các bước | (1) Chọn đồ trẻ thích. (2) Đặt trong hộp trong suốt/kệ cao, trẻ nhìn thấy. (3) Chờ 3–5 giây xem trẻ tự yêu cầu không. (4) Nếu chưa: gợi ý từ ít đến nhiều (chỉ vào thẻ → làm mẫu từ/cử chỉ → hỗ trợ thể chất nhẹ đưa thẻ). (5) Trẻ vừa yêu cầu: đưa ngay, kèm gọi tên ("Bóng!"). (6) Tạo 5–10 cơ hội rải trong buổi | |
| Điều chỉnh | Dễ hơn: chấp nhận mọi phương thức, giảm thời gian chờ. Khó hơn: 2 từ ("bóng nữa"), yêu cầu người lớn đứng xa. Theo sở thích: đồ chơi phát sáng, bong bóng xà phòng, hình nhân vật. Theo nhu cầu hỗ trợ: trẻ chưa có lời nói → thẻ hình/ảnh thật hoặc thiết bị trẻ đang dùng | |
| Điều kiện áp dụng | Trẻ có ít nhất một đồ vật/hoạt động ưa thích rõ ràng. Không áp dụng khi trẻ đang mệt, ốm, quá tải | |
| An toàn | Đồ ăn phù hợp, đã hỏi dị ứng; đồ chơi không nhỏ gây hóc; hộp không có cạnh sắc | |
| Thẻ EBP / nguồn | `EBP-NI`, `EBP-PP`, `EBP-TD`, `EBP-R`, `EBP-AAC` (khi dùng thẻ/thiết bị). Hume 2021 (CC BY 4.0); nguyên tắc NDBI (Schreibman 2015 — chỉ trích dẫn ý tưởng) | |
| Mức bằng chứng đề xuất | A (thực hành trong danh mục EBP) | |
| Câu cho phụ huynh | "Đặt bánh/đồ chơi bé thích ở chỗ bé thấy nhưng chưa lấy được. Chờ bé ra hiệu, nói hoặc chỉ, rồi đưa ngay và nói tên đồ vật." | |
| **Kết luận kiểm định** | ☐ Đề nghị duyệt ☐ Yêu cầu sửa ☐ Từ chối — Lý do: | Người kiểm định / ngày: |

## S02 — Làm theo chỉ dẫn 1 bước trong sinh hoạt · **Draft — chưa kiểm định, không dùng cho trẻ thật**

| Trường | Nội dung nháp | Góp ý chuyên gia |
|---|---|---|
| Mã | `COM.REC.001` · `G-COM.REC.001-01` v1 · `A-0008` v1 | |
| Trạng thái kiểm định · phiên bản | **Draft · v1** — mẫu, chưa được chuyên gia thật kiểm định; không dùng cho trẻ thật | |
| Lĩnh vực | Chính `COMMUNICATION`; phụ `LEARNING_SKILLS` | |
| Kỹ năng nền | Đáp lại khi được gọi tên — `SOC.RSP.001` (S03); nhìn theo hướng chỉ — `SOC.JA.001` (S04) | |
| Mục tiêu (ABCD) | *Khi* người lớn đưa một chỉ dẫn 1 bước quen thuộc trong sinh hoạt (ví dụ "đưa cô cái cốc", "ngồi xuống", "bỏ vào thùng"), *trẻ* thực hiện đúng trong ≤ 5 giây, *với mức hỗ trợ* `VERBAL` trở xuống (không kèm cử chỉ chỉ hướng), *đạt* ≥ 80% cơ hội trên ≥ 5 chỉ dẫn khác nhau, 3 buổi liên tiếp | |
| Chỉ số | Chính `TRIAL_PERCENT`; phụ `PROMPT_LEVEL` | |
| Khái quát / duy trì | ≥ 2 người (giáo viên, phụ huynh) và ≥ 2 bối cảnh (lớp, nhà); kiểm tra sau 2–4 tuần | |
| Hoạt động — vật liệu | Đồ dùng hằng ngày: cốc, dép, khăn, thùng đồ chơi | |
| Hoạt động — các bước | (1) Chọn 3–5 chỉ dẫn gắn với việc thật đang diễn ra (dọn đồ chơi, chuẩn bị ăn). (2) Gọi tên trẻ, chờ trẻ chú ý. (3) Nói chỉ dẫn ngắn, một lần. (4) Chờ 5 giây. (5) Chưa làm: lặp lại kèm cử chỉ chỉ → làm mẫu → hỗ trợ thể chất nhẹ. (6) Làm xong: khen cụ thể, để việc có kết quả tự nhiên ("con đưa cốc, cô rót nước cho con") | |
| Điều chỉnh | Dễ hơn: chỉ dẫn kèm cử chỉ, đồ vật trong tầm tay. Khó hơn: chỉ dẫn với đồ ở phòng khác, chỉ dẫn 2 bước (mục tiêu khác). Theo sở thích: chỉ dẫn trong trò chơi trẻ thích ("cho ô tô vào gara"). Theo nhu cầu hỗ trợ: trẻ khiếm thính/dùng thủ ngữ → chỉ dẫn bằng phương thức trẻ hiểu | |
| Điều kiện áp dụng | Trẻ đã có đáp ứng ổn định khi được gọi tên. Tiếng Việt hoặc ngôn ngữ ở nhà của trẻ (002 ghi nhận) | |
| An toàn | Không yêu cầu cầm vật nóng, vật dễ vỡ, vật sắc | |
| Thẻ EBP / nguồn | `EBP-NI`, `EBP-PP`, `EBP-TD`, `EBP-R`, `EBP-PII` (hướng dẫn phụ huynh). Hume 2021 | |
| Mức bằng chứng đề xuất | A | |
| Câu cho phụ huynh | "Khi nhờ bé việc nhỏ, gọi tên bé trước, nói ngắn một lần rồi chờ một chút. Bé làm xong thì khen đúng việc bé vừa làm." | |
| **Kết luận kiểm định** | ☐ Đề nghị duyệt ☐ Yêu cầu sửa ☐ Từ chối — Lý do: | Người kiểm định / ngày: |

## S03 — Đáp lại khi được gọi tên · **Draft — chưa kiểm định, không dùng cho trẻ thật**

| Trường | Nội dung nháp | Góp ý chuyên gia |
|---|---|---|
| Mã | `SOC.RSP.001` · `G-SOC.RSP.001-01` v1 · `A-0002` v1 | |
| Trạng thái kiểm định · phiên bản | **Draft · v1** — mẫu, chưa được chuyên gia thật kiểm định; không dùng cho trẻ thật | |
| Lĩnh vực | Chính `SOCIAL_INTERACTION` | |
| Kỹ năng nền | Hướng chú ý tới người lớn vài giây — `SOC.RSP.002` | |
| Mục tiêu (ABCD) | *Khi* người lớn quen gọi tên trẻ từ 1–2 m trong lúc trẻ đang chơi, *trẻ* quay đầu, hướng người về phía người gọi hoặc đáp lời trong ≤ 5 giây, *độc lập*, *đạt* ≥ 4/5 cơ hội trong 3 buổi liên tiếp, với ≥ 2 người | |
| Chỉ số | Chính `LATENCY` (chọn khoảng ≤ 5 giây / > 5 giây / không đáp); phụ `TRIAL_PERCENT` | |
| Khái quát / duy trì | Gọi tên ở nhà bởi ông bà/bố mẹ; kiểm tra sau 2 tuần | |
| Hoạt động — các bước | (1) Gọi tên một lần (không gọi liên tục). (2) Trẻ quay lại: ngay lập tức đưa điều trẻ thích (thổi bong bóng, đưa đồ chơi, cù nhẹ nếu trẻ thích). (3) Sau 5 giây chưa quay: tiến gần, gọi kèm cử chỉ/vật trẻ thích ngang tầm mắt. (4) Giảm dần hỗ trợ. (5) 5–8 cơ hội/buổi, xen giữa hoạt động | |
| Điều chỉnh | Dễ hơn: gọi khi ở gần, ít tiếng ồn. Khó hơn: gọi từ xa, khi trẻ đang chơi đồ rất thích, người gọi lạ hơn. Văn hóa: chấp nhận định hướng cơ thể hoặc đáp lời ("dạ") thay cho nhìn mắt | |
| Điều kiện áp dụng | Áp dụng cho trẻ nghe được giọng nói. Nếu trẻ ít đáp ứng với âm thanh nói chung: **chuyên gia** cân nhắc đề nghị gia đình kiểm tra thính lực (phần mềm không kết luận) | |
| An toàn | Không gọi tên rồi đưa ngay yêu cầu khó chịu (tránh gắn tên với trải nghiệm tiêu cực); chỉ cù khi trẻ thích và đồng ý | |
| Thẻ EBP / nguồn | `EBP-NI`, `EBP-PP`, `EBP-R`, `EBP-PII`. Hume 2021 | |
| Mức bằng chứng đề xuất | A | |
| Câu cho phụ huynh | "Gọi tên bé một lần. Khi bé quay lại, cho bé ngay điều bé thích. Đừng gọi tên chỉ để nhắc việc bé không thích." | |
| **Kết luận kiểm định** | ☐ Đề nghị duyệt ☐ Yêu cầu sửa ☐ Từ chối — Lý do: | Người kiểm định / ngày: |

## S04 — Nhìn theo hướng người lớn chỉ (đáp ứng chú ý chung) · **Draft — chưa kiểm định, không dùng cho trẻ thật**

| Trường | Nội dung nháp | Góp ý chuyên gia |
|---|---|---|
| Mã | `SOC.JA.001` · `G-SOC.JA.001-01` v1 · `A-0009` v1 | |
| Trạng thái kiểm định · phiên bản | **Draft · v1** — mẫu, chưa được chuyên gia thật kiểm định; không dùng cho trẻ thật | |
| Lĩnh vực | Chính `SOCIAL_INTERACTION`; phụ `COMMUNICATION` | |
| Kỹ năng nền | Đáp lại khi được gọi tên — `SOC.RSP.001` (S03) | |
| Mục tiêu (ABCD) | *Khi* người lớn nói "nhìn kìa" và chỉ tay vào một vật thú vị cách 1–3 m, *trẻ* hướng mắt/đầu về phía vật trong ≤ 3 giây, *với mức hỗ trợ* `GESTURE_VISUAL` (chính cử chỉ chỉ tay) và không cần chạm/xoay người trẻ, *đạt* ≥ 4/5 cơ hội trong 3 buổi liên tiếp | |
| Chỉ số | Chính `TRIAL_PERCENT`; phụ `LATENCY` | |
| Khái quát / duy trì | Ngoài sân, trong sách tranh, ở nhà; kiểm tra sau 2 tuần | |
| Hoạt động — vật liệu | Đồ vật hấp dẫn (đồ chơi phát sáng, quả bóng, tranh lớn) đặt sẵn quanh phòng | |
| Hoạt động — các bước | (1) Đặt trước 3–4 đồ hấp dẫn quanh phòng. (2) Ngồi cạnh trẻ, nói "nhìn kìa!" với giọng hào hứng, chỉ tay. (3) Trẻ nhìn: đến lấy đồ chơi cùng trẻ, chơi ngắn. (4) Chưa nhìn: chỉ gần hơn, làm đồ vật phát ra âm thanh/ánh sáng, rồi giảm dần. (5) Bắt đầu với vật gần, tăng dần khoảng cách | |
| Điều chỉnh | Dễ hơn: vật gần, có âm thanh/chuyển động; chạm vào vật khi chỉ. Khó hơn: vật xa, vật tĩnh, chỉ bằng ánh mắt. Theo sở thích: nhân vật trẻ thích dán trên tường | |
| Điều kiện áp dụng | Trẻ nhìn được vật ở khoảng cách 1–3 m. Trẻ khiếm thị: không áp dụng nguyên mẫu, chuyên gia điều chỉnh bằng âm thanh/xúc giác | |
| An toàn | Đồ vật đặt chắc chắn, không treo cao có thể rơi; không gian đi lại trống | |
| Thẻ EBP / nguồn | `EBP-NI`, `EBP-PP`, `EBP-MD`, `EBP-R`. Hume 2021 | |
| Mức bằng chứng đề xuất | A | |
| Câu cho phụ huynh | "Khi thấy thứ gì thú vị, nói 'nhìn kìa' và chỉ tay. Khi bé nhìn theo, cùng bé nói về thứ đó." | |
| **Kết luận kiểm định** | ☐ Đề nghị duyệt ☐ Yêu cầu sửa ☐ Từ chối — Lý do: | Người kiểm định / ngày: |

## S05 — Luân phiên đơn giản với người lớn · **Draft — chưa kiểm định, không dùng cho trẻ thật**

| Trường | Nội dung nháp | Góp ý chuyên gia |
|---|---|---|
| Mã | `PLY.SOC.001` · `G-PLY.SOC.001-01` v1 · `A-0003` v1 | |
| Trạng thái kiểm định · phiên bản | **Draft · v1** — mẫu, chưa được chuyên gia thật kiểm định; không dùng cho trẻ thật | |
| Lĩnh vực | Chính `PLAY_ENGAGEMENT`; phụ `SOCIAL_INTERACTION` | |
| Kỹ năng nền | Chơi chức năng với đồ vật — `PLY.EXP.002`; chờ ngắn (vài giây) — `EMO.TOL.001` | |
| Mục tiêu (ABCD) | *Trong* trò chơi hai người với một đồ chơi (lăn bóng, xếp tháp), *trẻ* thực hiện lượt của mình và chờ lượt người lớn, duy trì ≥ 4 lượt liên tiếp, *với mức hỗ trợ* `VERBAL` trở xuống, trong 3 buổi liên tiếp | |
| Chỉ số | Chính `FREQUENCY` (số lượt liên tiếp tối đa); phụ `PROMPT_LEVEL` | |
| Hoạt động — các bước | (1) Ngồi đối diện khoảng 1 m. (2) Nói "lượt cô – lượt con", lăn bóng. (3) Dùng thẻ "lượt của…" nếu cần. (4) Khen cụ thể khi trẻ chờ. (5) Kết thúc khi trẻ còn vui | |
| Điều chỉnh | Dễ hơn: bắt đầu 2 lượt rồi chơi tự do. Khó hơn: thêm bạn thứ ba. Theo sở thích: ô tô đẩy qua lại, gõ trống luân phiên | |
| Điều kiện áp dụng | Trẻ chịu ngồi/đứng gần người lớn trong vài phút | |
| An toàn | Bóng mềm; không gian trống | |
| Thẻ EBP / nguồn | `EBP-NI`, `EBP-VS`, `EBP-MD`, `EBP-PBII` (biến thể nhóm). Hume 2021 | |
| Mức bằng chứng đề xuất | A | |
| Câu cho phụ huynh | "Chơi lăn bóng qua lại, nói 'lượt mẹ – lượt con'. Khen khi bé chờ lượt." | |
| **Kết luận kiểm định** | ☐ Đề nghị duyệt ☐ Yêu cầu sửa ☐ Từ chối — Lý do: | Người kiểm định / ngày: |

## S06 — Chơi giả vờ một bước với đồ vật · **Draft — chưa kiểm định, không dùng cho trẻ thật**

| Trường | Nội dung nháp | Góp ý chuyên gia |
|---|---|---|
| Mã | `PLY.SYM.001` · `G-PLY.SYM.001-01` v1 · `A-0010` v1 | |
| Trạng thái kiểm định · phiên bản | **Draft · v1** — mẫu, chưa được chuyên gia thật kiểm định; không dùng cho trẻ thật | |
| Lĩnh vực | Chính `PLAY_ENGAGEMENT`; phụ `COMMUNICATION` | |
| Kỹ năng nền | Bắt chước hành động với đồ vật — `LRN.IMI.001` (S11); chơi chức năng với đồ vật — `PLY.EXP.002` | |
| Mục tiêu (ABCD) | *Khi* có bộ đồ chơi giả vờ (búp bê/thú bông, thìa, bát, cốc), *trẻ* tự thực hiện ≥ 1 hành động giả vờ hướng vào búp bê/người khác (cho ăn, cho uống, đắp chăn), *với mức hỗ trợ* `MODEL` trở xuống lúc đầu, mục tiêu `INDEPENDENT`, *đạt* ≥ 3 hành động giả vờ tự phát trong một buổi 10 phút, ở 3 buổi liên tiếp | |
| Chỉ số | Chính `FREQUENCY` (số hành động giả vờ tự phát/buổi); phụ `PROMPT_LEVEL` | |
| Hoạt động — các bước | (1) Bày bộ đồ chơi quen thuộc với gia đình VN (bát, thìa, đũa nhựa to, cốc). (2) Người lớn làm mẫu vui: "Gấu đói rồi, cho gấu ăn nào – măm măm". (3) Đưa đồ cho trẻ, chờ. (4) Trẻ làm: hưởng ứng ("Gấu no rồi!"). (5) Mở rộng dần: cho gấu uống, đắp chăn, ru ngủ | |
| Điều chỉnh | Dễ hơn: đồ vật giống thật, chỉ một hành động. Khó hơn: dùng vật thay thế (khối gỗ làm "điện thoại"), nối 2 hành động. Theo sở thích: nhân vật trẻ thích, ô tô "đổ xăng" | |
| Điều kiện áp dụng | Trẻ đã bắt chước được một số hành động với đồ vật | |
| An toàn | Thìa/đũa nhựa to, không sắc; không dùng đồ ăn thật nhỏ | |
| Thẻ EBP / nguồn | `EBP-MD`, `EBP-NI`, `EBP-PP`, `EBP-R`. Hume 2021; nguyên tắc NDBI (Schreibman 2015 — trích dẫn) | |
| Mức bằng chứng đề xuất | A (thực hành); B (cho kết cục "chơi giả vờ" cụ thể — chuyên gia đối chiếu ma trận kết cục) | |
| Câu cho phụ huynh | "Chơi cho gấu ăn, cho gấu ngủ cùng bé. Làm mẫu vui, rồi đưa đồ cho bé thử." | |
| **Kết luận kiểm định** | ☐ Đề nghị duyệt ☐ Yêu cầu sửa ☐ Từ chối — Lý do: | Người kiểm định / ngày: |

## S07 — Rửa tay theo các bước · **Draft — chưa kiểm định, không dùng cho trẻ thật**

| Trường | Nội dung nháp | Góp ý chuyên gia |
|---|---|---|
| Mã | `SLF.HYG.001` · `G-SLF.HYG.001-01` v1 · `A-0004` v1 | |
| Trạng thái kiểm định · phiên bản | **Draft · v1** — mẫu, chưa được chuyên gia thật kiểm định; không dùng cho trẻ thật | |
| Lĩnh vực | Chính `SELF_CARE`; phụ `ADAPTIVE` | |
| Kỹ năng nền | Làm theo chỉ dẫn 1 bước — `COM.REC.001` (S02); đứng vững ở bồn rửa/bục — `MOT.GRS.002` | |
| Mục tiêu (ABCD) | *Khi* được nhắc "đi rửa tay" trước bữa ăn tại bồn quen thuộc, *trẻ* thực hiện chuỗi 7 bước *với* mọi bước ở mức `INDEPENDENT` hoặc `GESTURE_VISUAL` (bảng hình), *đạt* 100% bước trong 3 lần liên tiếp, ở ≥ 2 bồn rửa (trung tâm và nhà) | |
| Chỉ số | Chính `TASK_ANALYSIS` (7 bước: mở vòi → làm ướt tay → lấy xà phòng → xoa lòng, mu, kẽ ngón → xả → khóa vòi → lau khô) | |
| Hoạt động — các bước | Bảng hình 7 bước (ảnh tự chụp/hình tự vẽ) dán cạnh bồn; dạy theo chuỗi thuận hoặc ngược (chuyên gia chọn); giảm hỗ trợ từng bước; có thể dùng video người lớn tự quay làm mẫu (không quay trẻ thật khi chưa có đồng ý) | |
| Điều chỉnh | Dễ hơn: người lớn làm các bước cuối, trẻ làm bước đầu (hoặc ngược lại). Khó hơn: bồn lạ, không có bảng hình. Văn hóa: vòi gạt, chậu nước, gáo | |
| Điều kiện áp dụng | Trẻ đứng hoặc ngồi vững ở bồn (có bục) | |
| An toàn | Kiểm tra nhiệt độ nước (tránh bỏng); sàn chống trơn; bục vững; xà phòng hợp da trẻ | |
| Thẻ EBP / nguồn | `EBP-TA`, `EBP-VS`, `EBP-VM`, `EBP-PP`, `EBP-R`. Hume 2021 | |
| Mức bằng chứng đề xuất | A | |
| Câu cho phụ huynh | "Dán hình các bước cạnh chỗ rửa tay. Chỉ vào hình thay vì nói nhiều; bé làm được bước nào thì để bé tự làm bước đó." | |
| **Kết luận kiểm định** | ☐ Đề nghị duyệt ☐ Yêu cầu sửa ☐ Từ chối — Lý do: | Người kiểm định / ngày: |

## S08 — Cởi và cất dép/giày khi vào lớp hoặc vào nhà · **Draft — chưa kiểm định, không dùng cho trẻ thật**

| Trường | Nội dung nháp | Góp ý chuyên gia |
|---|---|---|
| Mã | `SLF.DRS.001` · `G-SLF.DRS.001-01` v1 · `A-0011` v1 | |
| Trạng thái kiểm định · phiên bản | **Draft · v1** — mẫu, chưa được chuyên gia thật kiểm định; không dùng cho trẻ thật | |
| Lĩnh vực | Chính `SELF_CARE`; phụ `MOTOR` | |
| Kỹ năng nền | Ngồi/đứng giữ thăng bằng khi cúi — `MOT.GRS.002`; dùng hai tay phối hợp kéo/đẩy — `MOT.FIN.002` | |
| Mục tiêu (ABCD) | *Khi* đến cửa lớp/cửa nhà, *trẻ* cởi dép/giày (loại không buộc dây) và đặt vào đúng ô/kệ, *với* mọi bước ở mức `GESTURE_VISUAL` trở xuống, *đạt* 100% bước trong 4/5 lần đến lớp liên tiếp | |
| Chỉ số | Chính `TASK_ANALYSIS` (4 bước: ngồi/đứng vịn → cởi chiếc 1 → cởi chiếc 2 → đặt vào ô có ảnh của trẻ) | |
| Hoạt động — các bước | (1) Ô để dép dán ảnh/ký hiệu riêng của trẻ. (2) Ghế thấp cạnh cửa. (3) Làm mẫu một lần. (4) Hỗ trợ từ nhiều đến ít; ưu tiên để trẻ tự làm bước cuối (đặt vào ô) và được khen. (5) Lặp lại mỗi lần đến lớp — hoạt động gắn thói quen, không tách buổi riêng | |
| Điều chỉnh | Dễ hơn: dép quai hậu lỏng, ghế có tay vịn. Khó hơn: giày có quai dán, đứng cởi không vịn. Theo sở thích: ô để dép có hình nhân vật trẻ thích | |
| Điều kiện áp dụng | Trẻ ngồi vững trên ghế thấp. Trẻ có khó khăn vận động đáng kể: OT/chuyên gia điều chỉnh tư thế trước | |
| An toàn | Ghế chắc, không lật; khu vực cửa không có bậc trơn | |
| Thẻ EBP / nguồn | `EBP-TA`, `EBP-VS`, `EBP-PP`, `EBP-R`, `EBP-NI`. Hume 2021 | |
| Mức bằng chứng đề xuất | A | |
| Câu cho phụ huynh | "Để một ghế thấp và chỗ để dép có hình của bé ở cửa. Mỗi lần về nhà, chờ bé tự cởi và cất; chỉ giúp phần bé chưa làm được." | |
| **Kết luận kiểm định** | ☐ Đề nghị duyệt ☐ Yêu cầu sửa ☐ Từ chối — Lý do: | Người kiểm định / ngày: |

## S09 — Ném bóng mềm vào thùng 🔶 · **Draft — chưa kiểm định, không dùng cho trẻ thật**

> 🔶 **Bắt buộc nhà trị liệu hoạt động (OT) hoặc chuyên gia vận động kiểm định trước khi duyệt.** Nội dung ở mức hoạt
> động vận động chung, an toàn; không phải chương trình trị liệu vận động.

| Trường | Nội dung nháp | Góp ý chuyên gia (ưu tiên OT) |
|---|---|---|
| Mã | `MOT.GRS.001` · `G-MOT.GRS.001-01` v1 · `A-0012` v1 | |
| Trạng thái kiểm định · phiên bản | **Draft · v1** — mẫu, chưa được chuyên gia thật kiểm định; không dùng cho trẻ thật | |
| Lĩnh vực | Chính `MOTOR`; phụ `PLAY_ENGAGEMENT` | |
| Kỹ năng nền | Đứng vững không vịn — `MOT.GRS.002`; cầm và thả vật có chủ đích — `MOT.FIN.001` | |
| Mục tiêu (ABCD) | *Khi* đứng cách thùng rộng miệng 1 m, *trẻ* ném bóng mềm (đường kính khoảng 10–15 cm) bằng một hoặc hai tay về phía thùng, bóng chạm/vào thùng, *với mức hỗ trợ* `GESTURE_VISUAL` trở xuống, *đạt* ≥ 3/5 lần ném trong 3 buổi liên tiếp | |
| Chỉ số | Chính `TRIAL_PERCENT`; phụ `PROMPT_LEVEL` | |
| Hoạt động — các bước | (1) Vạch đứng bằng băng dính màu. (2) Người lớn làm mẫu ném vui, đếm "1-2-3 ném!". (3) Trẻ ném; vào thùng hay không đều khen cố gắng. (4) Có thể chơi luân phiên với bạn (kết hợp S05) | |
| Điều chỉnh | Dễ hơn: thùng gần (50 cm), thùng to, cho phép thả từ trên xuống. Khó hơn: xa hơn, thùng nhỏ hơn, ném bằng một tay. Theo sở thích: bóng màu yêu thích, thùng có hình "miệng" nhân vật. Theo nhu cầu: trẻ cần vận động nhiều → nhiều lượt nhanh; trẻ nhạy cảm âm thanh → tránh thùng kim loại kêu to | |
| Điều kiện áp dụng | Trẻ đứng vững không vịn. Trẻ có vấn đề y khoa về vận động/cơ xương, động kinh không kiểm soát: chỉ dùng khi OT/bác sĩ đồng ý | |
| An toàn | Chỉ bóng mềm, nhẹ; khoảng trống ≥ 2 m, không có cạnh bàn sắc; không ném về phía người; sàn khô, không trơn; dừng nếu trẻ mệt, thở gấp, đau | |
| Thẻ EBP / nguồn | `EBP-EXM`, `EBP-MD`, `EBP-PP`, `EBP-R`. Hume 2021 (EBP Vận động và thể dục) | |
| Mức bằng chứng đề xuất | A cho thực hành vận động nói chung; kết cục cụ thể do OT xác định | |
| Câu cho phụ huynh | "Lấy một cái chậu/thùng và quả bóng mềm, chơi ném vào thùng. Khen khi bé cố gắng, không chỉ khi trúng." | |
| **Kết luận kiểm định** | ☐ Đề nghị duyệt ☐ Yêu cầu sửa ☐ Từ chối — Lý do: | OT kiểm định / ngày: |

## S10 — Bỏ vật vào hộp có lỗ / xâu hạt to 🔶 · **Draft — chưa kiểm định, không dùng cho trẻ thật**

> 🔶 **Bắt buộc OT kiểm định** (cầm nắm, tư thế, nguy cơ hóc vật nhỏ).

| Trường | Nội dung nháp | Góp ý chuyên gia (ưu tiên OT) |
|---|---|---|
| Mã | `MOT.FIN.001` · `G-MOT.FIN.001-01` v1 · `A-0013` v1 | |
| Trạng thái kiểm định · phiên bản | **Draft · v1** — mẫu, chưa được chuyên gia thật kiểm định; không dùng cho trẻ thật | |
| Lĩnh vực | Chính `MOTOR`; phụ `LEARNING_SKILLS` | |
| Kỹ năng nền | Với lấy và cầm vật — `MOT.FIN.000` (kỹ năng nền sớm, chuyên gia đặt mã); ngồi vững ở bàn — `LRN.RDY.001` | |
| Mục tiêu (ABCD) | *Khi* ngồi ở bàn với hộp có lỗ (hoặc dây xâu đầu cứng và hạt to), *trẻ* dùng ngón cái–ngón trỏ nhặt và bỏ/xâu ≥ 5 vật liên tiếp, *với mức hỗ trợ* `GESTURE_VISUAL` trở xuống, *đạt* 4/5 lần thử trong 3 buổi liên tiếp | |
| Chỉ số | Chính `TRIAL_PERCENT` (lần thử hoàn thành ≥ 5 vật); phụ `PROMPT_LEVEL` | |
| Hoạt động — các bước | (1) Hộp sữa/hộp nhựa khoét lỗ vừa vật (nắp chai lớn, khối gỗ). (2) Làm mẫu, vật rơi tạo âm thanh vui. (3) Đưa từng vật, sau đó để cả rổ. (4) Biến thể xâu hạt: dây đầu cứng, hạt đường kính lớn | |
| Điều chỉnh | Dễ hơn: lỗ to, vật to, cả bàn tay. Khó hơn: lỗ nhỏ hơn, vật dẹt cần xoay hướng, hạt nhỏ hơn (vẫn trên ngưỡng an toàn). Theo sở thích: "cho xe vào gara", "cho cá vào hồ". Theo nhu cầu: trẻ cần vận động → đặt rổ ở xa để đi lấy | |
| Điều kiện áp dụng | Trẻ ngồi được ở bàn vài phút. Trẻ còn cho đồ vào miệng: chỉ vật kích thước lớn, giám sát 1-1 | |
| An toàn | **Không** dùng vật nhỏ hơn khoảng 3 cm, hạt nhỏ, nút áo, đồng xu; đếm vật trước và sau hoạt động; cạnh lỗ hộp phải mài nhẵn | |
| Thẻ EBP / nguồn | `EBP-MD`, `EBP-PP`, `EBP-R`, `EBP-TA` (biến thể xâu nhiều bước). Hume 2021 | |
| Mức bằng chứng đề xuất | A cho thực hành; mục tiêu vận động tinh cụ thể: OT xác định | |
| Câu cho phụ huynh | "Khoét lỗ trên hộp sữa, cho bé bỏ nắp chai to vào. Luôn ngồi cạnh bé và đếm lại đồ sau khi chơi." | |
| **Kết luận kiểm định** | ☐ Đề nghị duyệt ☐ Yêu cầu sửa ☐ Từ chối — Lý do: | OT kiểm định / ngày: |

## S11 — Bắt chước hành động với đồ vật · **Draft — chưa kiểm định, không dùng cho trẻ thật**

| Trường | Nội dung nháp | Góp ý chuyên gia |
|---|---|---|
| Mã | `LRN.IMI.001` · `G-LRN.IMI.001-01` v1 · `A-0005` v1 | |
| Trạng thái kiểm định · phiên bản | **Draft · v1** — mẫu, chưa được chuyên gia thật kiểm định; không dùng cho trẻ thật | |
| Lĩnh vực | Chính `LEARNING_SKILLS`; phụ `SOCIAL_INTERACTION` | |
| Kỹ năng nền | Hướng chú ý tới người lớn vài giây — `SOC.RSP.002`; cầm và thả vật có chủ đích — `MOT.FIN.001` | |
| Mục tiêu (ABCD) | *Khi* người lớn làm mẫu một hành động với đồ vật (gõ trống, cho khối vào hộp, đẩy xe) và nói "con làm đi", *trẻ* bắt chước trong ≤ 5 giây, *với mức hỗ trợ* `GESTURE_VISUAL` trở xuống, *đạt* ≥ 80% cơ hội trên ≥ 5 hành động khác nhau, 3 buổi liên tiếp | |
| Chỉ số | Chính `TRIAL_PERCENT`; phụ `PROMPT_LEVEL` | |
| Hoạt động — các bước | Hai bộ đồ vật giống nhau (của người lớn và của trẻ); ưu tiên hành động vui, có hiệu ứng; xen hành động đã biết và hành động mới (tạo đà); có thể nhúng vào bài hát | |
| Điều chỉnh | Dễ hơn: hành động trẻ đã tự làm. Khó hơn: hành động 2 bước, bắt chước động tác không có đồ vật. Theo sở thích: đồ vật theo nhóm sở thích | |
| Điều kiện áp dụng | Trẻ cầm nắm được đồ vật cỡ vừa | |
| An toàn | Đồ vật lớn hơn ngưỡng hóc; gõ trống nhẹ nếu trẻ nhạy cảm âm thanh | |
| Thẻ EBP / nguồn | `EBP-MD`, `EBP-PP`, `EBP-R`, `EBP-BMI`, `EBP-MMI` (biến thể bài hát). Hume 2021 | |
| Mức bằng chứng đề xuất | A | |
| Câu cho phụ huynh | "Lấy hai cái thìa/hai cái trống. Mẹ làm trước, rồi mời bé làm theo. Xen việc bé đã biết với việc mới." | |
| **Kết luận kiểm định** | ☐ Đề nghị duyệt ☐ Yêu cầu sửa ☐ Từ chối — Lý do: | Người kiểm định / ngày: |

## S12 — Ghép cặp ảnh giống nhau · **Draft — chưa kiểm định, không dùng cho trẻ thật**

| Trường | Nội dung nháp | Góp ý chuyên gia |
|---|---|---|
| Mã | `LRN.MTC.001` · `G-LRN.MTC.001-01` v1 · `A-0014` v1 | |
| Trạng thái kiểm định · phiên bản | **Draft · v1** — mẫu, chưa được chuyên gia thật kiểm định; không dùng cho trẻ thật | |
| Lĩnh vực | Chính `LEARNING_SKILLS` | |
| Kỹ năng nền | Bắt chước hành động với đồ vật — `LRN.IMI.001` (S11); ngồi ở bàn vài phút — `LRN.RDY.001` | |
| Mục tiêu (ABCD) | *Khi* có 3 ảnh mẫu trên bàn và được đưa 1 ảnh giống một trong 3 ảnh, kèm lời "tìm giống", *trẻ* đặt ảnh lên đúng ảnh giống, *với mức hỗ trợ* `VERBAL` trở xuống, *đạt* ≥ 80% lượt trên ≥ 10 cặp ảnh khác nhau, 3 buổi liên tiếp | |
| Chỉ số | Chính `TRIAL_PERCENT`; phụ `PROMPT_LEVEL` | |
| Hoạt động — các bước | (1) In 2 bản ảnh đồ vật quen (cốc, dép, xe máy, bát) hoặc **ảnh người thân do gia đình cung cấp** (chỉ lưu trong hồ sơ trẻ theo đồng ý, không đưa vào thư viện). (2) Bắt đầu 1 ảnh mẫu, tăng lên 2, 3. (3) Đổi vị trí ảnh mẫu mỗi lượt. (4) Khen ngay khi đặt đúng | |
| Điều chỉnh | Dễ hơn: ghép đồ vật thật với đồ vật thật, 1 lựa chọn. Khó hơn: ghép đồ vật thật với ảnh, ảnh khác màu/khác góc chụp, 4–5 lựa chọn. Theo sở thích: ảnh xe, con vật, nhân vật trẻ thích | |
| Điều kiện áp dụng | Trẻ nhìn và phân biệt được ảnh kích thước khoảng bàn tay | |
| An toàn | Ảnh ép plastic, góc bo tròn | |
| Thẻ EBP / nguồn | `EBP-DTT` hoặc `EBP-NI` (chuyên gia chọn cách dạy), `EBP-PP`, `EBP-R`, `EBP-VS`. Hume 2021 | |
| Mức bằng chứng đề xuất | A | |
| Câu cho phụ huynh | "Chơi 'tìm hình giống nhau' với ảnh đồ vật trong nhà. Bắt đầu với ít ảnh, bé làm đúng thì thêm dần." | |
| **Kết luận kiểm định** | ☐ Đề nghị duyệt ☐ Yêu cầu sửa ☐ Từ chối — Lý do: | Người kiểm định / ngày: |

## S13 — Xin nghỉ bằng thẻ hoặc lời khi cần 🔶 · **Draft — chưa kiểm định, không dùng cho trẻ thật**

> 🔶 **Bắt buộc chuyên gia hành vi/chuyên gia phụ trách lựa chọn cho từng trẻ.** Liên quan hành vi; không thay thế kế
> hoạch hỗ trợ hành vi. Câu hỏi Q6 (R1 có đưa mục tiêu loại này không) chưa được founder trả lời.

| Trường | Nội dung nháp | Góp ý chuyên gia |
|---|---|---|
| Mã | `EMO.HLP.001` · `G-EMO.HLP.001-01` v1 · `A-0007` v1 | |
| Trạng thái kiểm định · phiên bản | **Draft · v1** — mẫu, chưa được chuyên gia thật kiểm định; không dùng cho trẻ thật | |
| Lĩnh vực | Chính `EMOTION_REGULATION`; phụ `COMMUNICATION` | |
| Kỹ năng nền | Yêu cầu đồ vật ưa thích — `COM.REQ.001` (S01); dùng thẻ hình hoặc lời có chức năng | |
| Mục tiêu (ABCD) | *Khi* có dấu hiệu mệt/khó chịu trong hoạt động (do chuyên gia mô tả cho từng trẻ trong IEP), *trẻ* xin nghỉ bằng cách đưa/chạm thẻ "nghỉ" hoặc nói "nghỉ", *với mức hỗ trợ* `GESTURE_VISUAL` trở xuống, *đạt* ≥ 80% tình huống được ghi nhận trong 2 tuần | |
| Chỉ số | Chính `FREQUENCY` (số lần xin nghỉ phù hợp); phụ `PROMPT_LEVEL` | |
| Hoạt động — các bước | (1) Chuẩn bị góc nghỉ yên tĩnh (không khóa, có người giám sát). (2) Dạy khi trẻ **bình tĩnh** (thực hành trong trò chơi). (3) Nhắc dùng thẻ khi thấy dấu hiệu sớm. (4) **Luôn** chấp nhận yêu cầu nghỉ (ngắn, có hẹn giờ trực quan). (5) Quay lại với nhiệm vụ dễ | |
| Điều chỉnh | Dễ hơn: thẻ luôn trong tầm tay, chạm là đủ. Khó hơn: tự lấy thẻ ở vị trí cố định, nói câu "con muốn nghỉ". Trẻ lớn hơn: kết hợp câu chuyện xã hội | |
| Điều kiện áp dụng | Chỉ khi chuyên gia đã chọn cho trẻ cụ thể. Nếu khó chịu kéo dài/hành vi nghiêm trọng: chuyên gia đánh giá riêng | |
| An toàn | Góc nghỉ **không** phải phòng cách ly, không khóa, không dùng như hình phạt; luôn có người giám sát | |
| Thẻ EBP / nguồn | `EBP-FCT`, `EBP-VS`, `EBP-AAC`, `EBP-SN`. Hume 2021. FCT thường dựa trên `EBP-FBA` do chuyên gia thực hiện | |
| Mức bằng chứng đề xuất | A (thực hành); áp dụng cần đánh giá cá nhân | |
| Câu cho phụ huynh | (Chỉ hiển thị khi chuyên gia đã chọn cho trẻ) "Khi bé đưa thẻ 'nghỉ', cho bé nghỉ ngắn ở chỗ yên tĩnh rồi cùng quay lại." | |
| **Kết luận kiểm định** | ☐ Đề nghị duyệt ☐ Yêu cầu sửa ☐ Từ chối — Lý do: | Chuyên gia hành vi / ngày: |

## S14 — Chuyển tiếp giữa hoạt động theo lịch trình hình ảnh · **Draft — chưa kiểm định, không dùng cho trẻ thật**

| Trường | Nội dung nháp | Góp ý chuyên gia |
|---|---|---|
| Mã | `ADP.TRN.001` · `G-ADP.TRN.001-01` v1 · `A-0006` v1 | |
| Trạng thái kiểm định · phiên bản | **Draft · v1** — mẫu, chưa được chuyên gia thật kiểm định; không dùng cho trẻ thật | |
| Lĩnh vực | Chính `ADAPTIVE`; phụ `EMOTION_REGULATION` | |
| Kỹ năng nền | Ghép cặp ảnh — `LRN.MTC.001` (S12) hoặc hiểu ảnh đại diện hoạt động; làm theo chỉ dẫn 1 bước — `COM.REC.001` (S02) | |
| Mục tiêu (ABCD) | *Khi* người lớn báo kết thúc hoạt động và chỉ vào lịch trình hình ảnh, *trẻ* đến hoạt động tiếp theo trong ≤ 1 phút không cần hỗ trợ thể chất, *đạt* ≥ 4/5 lần chuyển tiếp trong 3 buổi liên tiếp | |
| Chỉ số | Chính `LATENCY`; phụ `PROMPT_LEVEL` | |
| Hoạt động — các bước | Lịch 3–5 hình (ảnh thật hoặc tự vẽ) theo thứ tự buổi; báo trước "còn 2 phút" (đồng hồ cát); trẻ gỡ/lật hình đã xong; xen hoạt động khó với hoạt động trẻ thích | |
| Điều chỉnh | Dễ hơn: lịch 2 hình "trước – sau", mang theo đồ vật đại diện hoạt động. Khó hơn: lịch dài cả buổi, lịch chữ. Theo sở thích: khung lịch có nhân vật trẻ thích | |
| Điều kiện áp dụng | Trẻ hiểu ảnh/đồ vật đại diện. Nếu chuyển tiếp thường dẫn tới hành vi nghiêm trọng: chuyên gia đánh giá riêng | |
| An toàn | Không kéo trẻ; hướng dẫn thể chất chỉ nhẹ, dừng khi trẻ chống cự | |
| Thẻ EBP / nguồn | `EBP-VS`, `EBP-ABI`, `EBP-PP`. Hume 2021. Không gọi là "TEACCH" (mục 1.1, dòng 15) | |
| Mức bằng chứng đề xuất | A | |
| Câu cho phụ huynh | "Dán 3 hình việc sắp làm (tắm – ăn – ngủ). Báo trước bé vài phút và chỉ vào hình tiếp theo." | |
| **Kết luận kiểm định** | ☐ Đề nghị duyệt ☐ Yêu cầu sửa ☐ Từ chối — Lý do: | Người kiểm định / ngày: |

## S15 — Yêu cầu điều chỉnh môi trường khi khó chịu với âm thanh 🔶 · **Draft — chưa kiểm định, không dùng cho trẻ thật**

> 🔶 **Bắt buộc OT kiểm định.** Nội dung là **điều chỉnh môi trường + dạy trẻ tự yêu cầu**, không phải can thiệp cảm
> giác chuyên sâu. Không dùng tên/quy trình Ayres Sensory Integration® (nhãn hiệu; chỉ OT được đào tạo). Câu hỏi Q7.

| Trường | Nội dung nháp | Góp ý chuyên gia (ưu tiên OT) |
|---|---|---|
| Mã | `SEN.SLF.001` · `G-SEN.SLF.001-01` v1 · `A-0015` v1 | |
| Trạng thái kiểm định · phiên bản | **Draft · v1** — mẫu, chưa được chuyên gia thật kiểm định; không dùng cho trẻ thật | |
| Lĩnh vực | Chính `SENSORY`; phụ `EMOTION_REGULATION`, `COMMUNICATION` | |
| Kỹ năng nền | Yêu cầu đồ vật ưa thích — `COM.REQ.001` (S01) | |
| Mục tiêu (ABCD) | *Khi* môi trường ồn (tiếng máy, tiếng hát tập thể) và trẻ có dấu hiệu khó chịu đã được chuyên gia mô tả trong hồ sơ, *trẻ* yêu cầu điều chỉnh (đưa thẻ "ồn quá", xin tai nghe chống ồn, hoặc xin sang góc yên tĩnh) bằng phương thức bất kỳ, *với mức hỗ trợ* `GESTURE_VISUAL` trở xuống, *đạt* ≥ 70% tình huống được ghi nhận trong 2 tuần | |
| Chỉ số | Chính `FREQUENCY` (số lần tự yêu cầu / số tình huống ghi nhận); phụ `PROMPT_LEVEL` | |
| Hoạt động — các bước | (1) Chuyên gia + gia đình xác định tình huống âm thanh gây khó chịu (dữ liệu hồ sơ 002, nhu cầu hỗ trợ cảm giác). (2) Chuẩn bị thẻ "ồn quá" và lựa chọn điều chỉnh: tai nghe chống ồn (nếu gia đình/OT đồng ý), góc yên tĩnh, giảm âm lượng. (3) Dạy khi trẻ bình tĩnh, bằng trò chơi đóng vai với âm thanh nhỏ. (4) Trong tình huống thật: nhắc dùng thẻ ở dấu hiệu sớm, đáp ứng ngay. (5) Giáo viên đồng thời giảm nguồn ồn có thể kiểm soát | |
| Điều chỉnh | Dễ hơn: người lớn chủ động đưa lựa chọn khi thấy dấu hiệu. Khó hơn: trẻ tự đến lấy tai nghe/tự sang góc yên tĩnh. Theo sở thích: thẻ có hình nhân vật trẻ thích | |
| Điều kiện áp dụng | Hồ sơ có ghi nhận nhu cầu hỗ trợ cảm giác về âm thanh (do chuyên gia/gia đình ghi). **Không** dùng để "luyện chịu đựng" bằng cách tăng dần tiếng ồn — việc đó (nếu có) do OT quyết định | |
| An toàn | Tai nghe chống ồn không dùng liên tục cả ngày khi chưa có ý kiến OT; không ép trẻ ở lại môi trường gây đau tai; theo dõi dấu hiệu đau tai/viêm tai → báo gia đình | |
| Thẻ EBP / nguồn | `EBP-ABI` (điều chỉnh môi trường trước), `EBP-FCT`, `EBP-VS`, `EBP-AAC`. Hume 2021 | |
| Mức bằng chứng đề xuất | B–C (điều chỉnh môi trường cảm giác: bằng chứng hạn chế; OT xác định) | |
| Câu cho phụ huynh | (Chỉ hiển thị khi chuyên gia đã chọn) "Khi bé đưa thẻ 'ồn quá', giúp bé ra chỗ yên tĩnh hoặc đeo tai nghe như đã thống nhất với cô." | |
| **Kết luận kiểm định** | ☐ Đề nghị duyệt ☐ Yêu cầu sửa ☐ Từ chối — Lý do: | OT kiểm định / ngày: |

---

## Góp ý chung của chuyên gia (ngoài từng mục)

| # | Chủ đề | Góp ý | Người góp ý / ngày |
|---|---|---|---|
| 1 | Taxonomy (nhóm kỹ năng còn thiếu/thừa) | | |
| 2 | Tiêu chí đạt mặc định (80%, 3 buổi, 5 cơ hội) | | |
| 3 | Thuật ngữ 5 mức hỗ trợ (D-18) | | |
| 4 | Kỹ năng nền (quan hệ nào sai/thiếu) | | |
| 5 | Phù hợp văn hóa, phương ngữ | | |
| 6 | Mục nào nên bỏ khỏi R1 | | |

Nguồn danh mục thực hành: Hume K. et al. (2021). *Evidence-Based Practices for Children, Youth, and Young Adults with
Autism: Third Generation Review*. J Autism Dev Disord 51:4013–4032. https://doi.org/10.1007/s10803-020-04844-2 —
CC BY 4.0 (trích đoạn trang Springer, kiểm 2026-12-03). Danh sách 28 thực hành dùng làm thẻ; định nghĩa tiếng Việt
do chuyên gia tự viết.
