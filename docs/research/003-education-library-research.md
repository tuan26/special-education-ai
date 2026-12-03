# Nghiên cứu nền cho Feature 003 — Thư viện giáo dục (mục tiêu kỹ năng, hoạt động, tiêu chí đo)

| Thuộc tính | Giá trị |
|---|---|
| Loại tài liệu | Nghiên cứu đầu vào cho `/speckit-specify` 003 (không phải spec, không phải nội dung chuyên môn đã duyệt) |
| Phiên bản | **Bản 2** — 2026-12-03 (bản 1 cùng ngày) |
| Người soạn | Agent nghiên cứu AI |
| Trạng thái | **Bản nháp — chờ founder và chuyên gia rà soát** |
| Liên quan | FR-020…FR-025 (Master Requirements v2.0), PB-003-01…08, D-09, D-18, Hiến chương I, III, IV, IX, XI; 002 `development_domains` (`specs/002-student-profile/data-model.md`) |
| Tệp đi kèm | `docs/research/003-sample-content-draft.md` — bộ 15 mục nội dung mẫu (Draft) có cột góp ý cho chuyên gia |

**Thay đổi bản 2 (theo yêu cầu founder 2026-12-03):**
- A — Thay cột "dùng thương mại" bằng **bảng phân loại giấy phép** (mục 1.1): mỗi nguồn thuộc đúng một nhóm, có URL,
  trích đoạn, ngày kiểm. Bổ sung nguồn mở dùng được thương mại (Hume 2021 CC BY 4.0, CDC "Learn the Signs. Act
  Early.", văn bản Bộ GD&ĐT, ký hiệu Mulberry). Sửa hai nhận định của bản 1: Sandbank 2023 là **CC BY-NC 4.0** (không
  phải "chưa rõ"); danh sách 28 EBP có thể lấy từ bản **CC BY 4.0** (Hume 2021) thay vì báo cáo FPG chưa rõ giấy phép.
- B — Thêm mục 10: định hướng thư viện biên soạn độc lập.
- C — Thêm mục 11: đặc tả 13 nội dung (taxonomy khớp mã đã chốt ở 002, đồ thị kỹ năng nền, D-18, quy trình
  Draft → In review → Approved → Retired, versioning, quy tắc AI truy xuất).
- D — Thêm mục 12: cách dùng thư viện theo hồ sơ cá nhân, không theo chẩn đoán.
- E — Chuyển và mở rộng nội dung mẫu từ 7 lên 15 mục sang tệp đi kèm; mục 8 còn bảng tóm tắt.

> **Cảnh báo bắt buộc.** Toàn bộ nội dung chuyên môn trong tài liệu này (taxonomy, cấu trúc mục tiêu, nội dung mẫu)
> là **bản nháp do AI nghiên cứu soạn — CHƯA được chuyên gia kiểm định, không dùng cho trẻ thật**. Theo Hiến chương
> III và IV, chỉ nội dung ở trạng thái "Đã duyệt" bởi chuyên gia có thẩm quyền mới được dùng. Mọi nhận định về bản
> quyền/giấy phép dưới đây là **thông tin tham khảo, cần xác nhận bởi luật sư** trước khi ra quyết định thương mại.

## 0. Phương pháp nghiên cứu và mức xác minh

- Công cụ: tìm kiếm web (WebSearch) và tải trang (WebFetch). Không dùng API trả phí.
- **Thử lại truy cập ngày 2026-12-03 (bản 2): vẫn bị chặn.** WebFetch trả lỗi `getaddrinfo ENOTFOUND` (host nằm ngoài
  danh sách mạng được phép của phiên) với: `www.who.int`, `ncaep.fpg.unc.edu`, `afirm.fpg.unc.edu`, và thêm
  `www.cdc.gov`, `pmc.ncbi.nlm.nih.gov`. Các API siêu dữ liệu giấy phép (`www.ebi.ac.uk` Europe PMC, `api.crossref.org`,
  `api.openalex.org`) bị proxy từ chối (HTTP 403). Muốn đọc toàn văn trang giấy phép cần founder cho phép các host này
  trong cài đặt mạng của môi trường (câu hỏi Q13).
- Vì vậy bằng chứng giấy phép ở mục 1.1 là **trích đoạn trang gốc do công cụ tìm kiếm trả về** (tiêu đề + URL + đoạn
  văn), không phải bản chụp trang. Mỗi dòng ghi rõ mức xác minh:
  - **[XM]** trích đoạn trực tiếp từ trang chính thức của chủ sở hữu/nhà xuất bản, có câu giấy phép rõ ràng.
  - **[XM-1P]** có bằng chứng nhưng gián tiếp (trang thứ cấp, nhãn kho lưu trữ, phiên bản giấy phép chưa thống nhất).
  - **[CXM]** chưa tìm thấy văn bản giấy phép.
- **Quy tắc phân loại (theo yêu cầu founder):** không kết luận "không được dùng thương mại" khi chưa thấy giấy phép cụ
  thể. Nguồn chưa thấy giấy phép → nhóm **Chưa xác minh**, không suy diễn sang nhóm khác. Mọi nhận định pháp lý là
  thông tin tham khảo, **cần luật sư xác nhận** trước khi thương mại hóa.
- Không sao chép nội dung/checklist của công cụ thương mại; chỉ mô tả ở mức chung.

---

## 1. Bảng nguồn

### 1.1. Bảng phân loại giấy phép (bản 2 — thay thế cột "Bản quyền" và "Dùng thương mại" của bảng 1.2)

**Định nghĩa 6 nhóm (mỗi nguồn thuộc đúng một nhóm):**

| Nhóm | Mã | Định nghĩa dùng trong tài liệu này |
|---|---|---|
| Public domain | `PD` | Không thuộc phạm vi bảo hộ quyền tác giả: tác phẩm của chính phủ liên bang Hoa Kỳ; văn bản quy phạm pháp luật, văn bản hành chính VN (Luật SHTT, Điều 15 khoản 2). Vẫn có thể có điều kiện về ghi nguồn, logo, hình bên thứ ba |
| Giấy phép cho phép thương mại | `OPEN-COM` | Giấy phép mở không có điều khoản NC (CC BY, CC BY-SA, CC BY-SA IGO). Phải ghi công; SA thì bản phái sinh cùng giấy phép |
| Chỉ phi thương mại | `OPEN-NC` | Giấy phép mở có điều khoản NC (CC BY-NC, CC BY-NC-SA, …) |
| Cần xin phép | `PERMISSION` | Đã thấy điều khoản của chủ sở hữu: giữ bản quyền và có quy trình xin phép/cấp phép |
| Chỉ tham khảo và trích dẫn | `CITE-ONLY` | Dự án chỉ dùng **ý tưởng, khái niệm, phương pháp, số liệu** (không thuộc phạm vi bảo hộ — Luật SHTT, Điều 15 khoản 3) + trích dẫn; không dùng văn bản/hình thức thể hiện |
| Chưa xác minh | `UNVERIFIED` | Chưa tìm thấy văn bản giấy phép; không suy đoán. Trong lúc chờ, chỉ được trích dẫn dữ kiện |

Ngày kiểm cho mọi dòng: **2026-12-03**. Cột "Quyết định dự án" là chính sách sử dụng của sản phẩm (định hướng B, mục 10),
tách khỏi tình trạng pháp lý.

| # | Nguồn | Nhóm | Bằng chứng (URL · trích đoạn ngắn) | Mức XM | Quyết định dự án |
|---|---|---|---|---|---|
| 1 | WHO (2022) Caregiver Skills Training (CST), bộ 5 phần | `OPEN-NC` | who.int/publications/i/item/9789240048836 · "Licence: CC BY-NC-SA 3.0 IGO"; bản hướng dẫn: "you may copy, redistribute and adapt the work for non-commercial purposes, provided the work is appropriately cited" | [XM] (trích đoạn trang WHO; host bị chặn khi tải trực tiếp) | Không đưa văn bản vào thư viện/AI. Học nguyên tắc (ý tưởng — `CITE-ONLY` ở mức khái niệm), trích dẫn; liên kết khóa OpenWHO cho phụ huynh. Muốn dùng văn bản → xin phép WHO (Q8) |
| 2 | WHO–UNICEF (2023) Global report on children with developmental disabilities | `OPEN-NC` | who.int/publications/i/item/9789240080232 · "available under the … CC BY-NC-SA 3.0 IGO licence … permit copying, redistribution and adaptation for non-commercial purposes" | [XM] | Trích dẫn số liệu bối cảnh; không tái bản |
| 3 | NICE CG170 (2013, cập nhật 2021) | `PERMISSION` | nice.org.uk/reusing-our-content/use-of-our-content-internationally · "cannot be used, except for personal educational purposes, outside of the United Kingdom without written permission from NICE supported by a signed licence agreement"; AI: trang use-of-our-content-for-ai-purposes, "not covered by the terms of this licence" | [XM] | Chỉ trích dẫn tên + URL; không xin phép ở R1 (Q8) |
| 4 | NICE CG128 (2011, cập nhật 2017) | `PERMISSION` | Như dòng 3 | [XM] | Chỉ dùng để xác định ranh giới "không chẩn đoán" |
| 5 | NCAEP — Steinbrenner et al. (2020) EBP Report (FPG–UNC) | `UNVERIFIED` | ncaep.fpg.unc.edu/wp-content/uploads/EBP-Report-2020.pdf · trích đoạn chỉ thấy "©2020" + trích dẫn đề xuất; không thấy điều khoản tái sử dụng. Host bị chặn | [CXM] | Không cần dùng: danh sách 28 EBP lấy từ bản CC BY (dòng 6) |
| 6 | **Hume et al. (2021)** Third Generation Review, J Autism Dev Disord 51:4013–4032, doi:10.1007/s10803-020-04844-2 (cùng dữ liệu NCAEP) | `OPEN-COM` | link.springer.com/article/10.1007/s10803-020-04844-2 · "licensed under a Creative Commons Attribution 4.0 International License, which permits use, sharing, adaptation, distribution and reproduction in any medium or format, as long as you give appropriate credit…"; bản đính chính 2022 (PMC11972181) đổi tên thành "Ayres Sensory Integration® (ASI®)" | [XM-1P] (trích đoạn tìm kiếm của trang Springer; cần mở trang chụp lại khi host được phép) | **Nguồn chính** cho danh mục thẻ EBP (mục 1.3): được dịch, chỉnh sửa, dùng thương mại với ghi công. Nhãn hiệu trong bài (ASI®) vẫn theo luật nhãn hiệu |
| 7 | AFIRM (FPG–UNC) | `UNVERIFIED` | afirm.fpg.unc.edu bị chặn; tìm kiếm không thấy điều khoản riêng của AFIRM (chỉ thấy chính sách chung của UNC) | [CXM] | Liên kết ngoài cho chuyên gia tự học; không nhúng tài liệu |
| 8 | Schreibman et al. (2015) NDBI, J Autism Dev Disord 45:2411–2428 | `UNVERIFIED` | link.springer.com/article/10.1007/s10803-015-2407-8; bản eScholarship ghi "published with open access at Springerlink.com" — **không thấy tên giấy phép** | [CXM] | Chỉ dùng nguyên tắc NDBI (ý tưởng) + trích dẫn. Kiểm lại khi mở được PMC4513196 |
| 9 | Sandbank et al. (2023) Project AIM, BMJ 383:e076733 | `OPEN-NC` | PMC (bản đính chính) và OSF osf.io/kr2cd · "Re-use permitted under CC BY-NC. No commercial re-use"; OSF: "CC-BY Attribution-NonCommercial 4.0 International" (25/09/2023) | [XM-1P] | Trích dẫn kết luận/số liệu (dữ kiện); không tái bản văn bản, bảng, hình |
| 10 | Reichow et al. (2018) Cochrane CD009260.pub3 | `UNVERIFIED` | Chưa tìm giấy phép | [CXM] | Trích dẫn kết luận |
| 11 | Dawson et al. (2010) Pediatrics; Rogers et al. (2019) JAACAP — RCT ESDM | `UNVERIFIED` | Chưa tìm giấy phép | [CXM] | Trích dẫn kết quả |
| 12 | Ganz et al. (2012) meta-analysis AAC, J Autism Dev Disord 42:60–74 | `UNVERIFIED` | Trang Springer không hiển thị trạng thái truy cập; bản trên CORE/OAKTrust là bản thảo tác giả, không ghi giấy phép | [CXM] | Trích dẫn kết quả |
| 13 | ESDM — sách và Curriculum Checklist (Rogers & Dawson; Guilford Press) | `PERMISSION` | guilford.com/permissions · "Guilford Press books, journals, and video programs may not be reproduced, in whole or in part, in any medium, without written permission"; checklist dùng nghiên cứu phải xin trực tiếp | [XM] (chính sách chung của NXB; chưa đọc trang bản quyền của chính cuốn checklist) | **Không xin phép, không dùng** (định hướng B). Chỉ trích dẫn RCT |
| 14 | PECS (Pyramid Educational Consultants) | `UNVERIFIED` | pecsusa.com — chưa đọc điều khoản sử dụng/đăng ký nhãn hiệu | [CXM] | Không dùng tên/giao thức; chỉ khái niệm "trao đổi tranh" (AAC, dòng 27) |
| 15 | TEACCH (UNC TEACCH Autism Program) | `UNVERIFIED` | teacch.com — có chương trình chứng nhận; chưa đọc điều khoản sử dụng tài liệu/nhãn hiệu | [CXM] | Không dùng tên "TEACCH"; chỉ khái niệm "hỗ trợ trực quan" |
| 16 | VB-MAPP (Sundberg; AVB Press) | `UNVERIFIED` | avbpress.com — không thấy thông báo bản quyền/quy trình xin phép trong trích đoạn; liên hệ contact@avbpress.com | [CXM] | **Không dùng nội dung** (định hướng B), không ánh xạ mã. Chỉ ghi "tên công cụ + kết quả" ở 002 |
| 17 | ABLLS-R (Partington; Behavior Analysts, Inc.) | `UNVERIFIED` | Chỉ thấy dòng "Copyright © 2010 by Behavior Analysts, Inc." trên bản sao không chính thức (Scribd); chưa có trang điều khoản của chủ sở hữu | [CXM] | Như dòng 16 |
| 18 | PEP-3 (Schopler et al.; PRO-ED) | `UNVERIFIED` | proedinc.com — chưa đọc điều khoản | [CXM] | Như dòng 16 |
| 19 | **CDC "Learn the Signs. Act Early."** — mốc phát triển, checklist (bản 2022) | `PD` | cdc.gov/other/agencymaterials.html · nội dung public domain được dùng lại với điều kiện ghi CDC/HHS là nơi phát triển, ghi rõ không hàm ý chính phủ bảo trợ, không thay đổi nội dung cốt lõi; logo CDC/HHS cần văn bản cho phép. stacks.cdc.gov gắn nhãn "Public Domain" cho nhiều tài liệu LTSAE. Trang customization: bản dịch phải dẫn tài liệu gốc, không dùng logo CDC/HHS, gửi ActEarly@cdc.gov xem xét. Ảnh có thể của bên thứ ba | [XM-1P] (trích đoạn; trang cdc.gov bị chặn; trạng thái kiểm theo **từng** tài liệu) | Dùng được làm **tài liệu tham khảo cho chuyên gia** khi viết kỹ năng nền, có ghi nguồn + tuyên bố miễn trừ. **Không** dùng mốc để so sánh/gắn nhãn trẻ (Hiến chương I). Không dùng ảnh trong tài liệu |
| 20 | Zubler et al. (2022) Evidence-Informed Milestones, Pediatrics | `UNVERIFIED` | Có bản thảo tác giả trên PMC9680195 và stacks.cdc.gov; không thấy giấy phép của bản xuất bản | [CXM] | Trích dẫn phương pháp |
| 21 | Thông tư 03/2018/TT-BGDĐT (giáo dục hòa nhập người khuyết tật; sửa đổi bởi TT 10/2025) | `PD` | Luật SHTT, Điều 15 khoản 2: "văn bản quy phạm pháp luật, văn bản hành chính … và bản dịch chính thức" không thuộc phạm vi bảo hộ (thuvienphapluat.vn, luatvietnam.vn); TT 03/2018 Điều 14 nhắc "kế hoạch giáo dục cá nhân" (pbgdpl.moj.gov.vn) | [XM-1P] (chưa đọc nguyên văn tại vbpl.vn; tình trạng hiệu lực trên các trang không thống nhất) | Dùng thuật ngữ và cấu trúc trường IEP; chuyên gia/luật sư xác nhận điều khoản hiện hành |
| 22 | Chương trình Giáo dục mầm non (Bộ GD&ĐT; TT 51/2020 sửa đổi) | `PD` | Như dòng 21 (văn bản QPPL); vbpl.vn có tệp TT 51/2020 | [XM-1P] (chưa đọc văn bản gốc, chưa xác định văn bản hợp nhất) | Tham khảo cách gọi lĩnh vực phát triển trong bối cảnh VN; không dùng làm chuẩn đánh giá trẻ |
| 23 | UNESCO — tài liệu cụ thể (chưa chọn) | `UNVERIFIED` | Nhiều tài liệu UNESCO dùng CC BY-SA 3.0 IGO (cho phép thương mại) nhưng một số dùng CC BY-NC-SA 3.0 IGO; phải đọc giấy phép in trên từng tài liệu | [CXM] cho từng tài liệu | Khi chuyên gia chọn tài liệu cụ thể → kiểm và thêm dòng riêng |
| 24 | UNICEF — ấn phẩm nói chung | `PERMISSION` | unicef.org (FAQ ấn phẩm) · cần "written permission from UNICEF" để tái bản; phi thương mại thường miễn phí, NXB thương mại có thể phải đóng góp; nyhqdoc.permit@unicef.org | [XM-1P] (FAQ văn phòng quốc gia; một số ấn phẩm hợp tác với WHO dùng CC BY-NC-SA — dòng 2) | Chỉ trích dẫn; ấn phẩm cụ thể kiểm riêng |
| 25 | ARASAAC (bộ ký hiệu hình AAC) | `OPEN-NC` | aulaabierta.arasaac.org/en/terms-of-use · dùng phi thương mại có ghi công; "use within any product or publication for commercial purposes is excluded"; phiên bản (3.0/4.0) chưa thống nhất | [XM] | Không dùng trong sản phẩm thu phí |
| 26 | Mulberry Symbols (bộ ký hiệu hình AAC) | `OPEN-COM` | opensymbols.org/repositories/mulberry · "Default License: CC BY-SA"; globalsymbols.com: bộ CC BY-SA "can be incorporated and integrated into both free and commercial products" | [XM-1P] (phiên bản 2.0 UK/2.0 chưa thống nhất) | Ứng viên cho thẻ hình mẫu; cần luật sư xem điều kiện SA đối với tài liệu ghép |
| 27 | Khái niệm/phương pháp: ABA, Verbal Behavior (mand, tact…), NDBI, AAC, phân tích nhiệm vụ, ABCD/SMART | `CITE-ONLY` | Luật SHTT, Điều 15 khoản 3: "Quy trình, hệ thống, phương pháp hoạt động, khái niệm, nguyên lý, số liệu" không thuộc phạm vi bảo hộ (luatvietnam.vn, thuvienphapluat.vn) | [XM-1P] (trang tư vấn pháp lý; cần luật sư xác nhận bản luật hợp nhất 2025) | Tự viết định nghĩa tiếng Việt, trích nguồn học thuật |
| 28 | S-Edu, Luca Education và chương trình thương mại khác | `UNVERIFIED` | Chưa đọc điều khoản (không cần cho mục đích dự án) | [CXM] | **Không tham khảo nội dung** (định hướng B, Hiến chương IV) — quyết định chính sách, không phải kết luận giấy phép |
| 29 | Hamdani et al. (2021) RCT CST Pakistan | `UNVERIFIED` | Chưa tìm giấy phép | [CXM] | Trích dẫn kết quả |

**Kết luận chính của bảng:**
- Nguồn **dùng được cho sản phẩm thương mại** (có điều kiện): Hume 2021 (CC BY 4.0) cho danh mục thực hành; CDC LTSAE
  (public domain, theo điều kiện của CDC) làm tham khảo; văn bản pháp quy VN; Mulberry (CC BY-SA); khái niệm/phương
  pháp khoa học (tự viết).
- `OPEN-NC` và `PERMISSION`: chỉ trích dẫn. `UNVERIFIED`: chỉ trích dẫn dữ kiện cho tới khi kiểm xong — **không** được
  hiểu là "cấm dùng thương mại".
- Định hướng của dự án **không phụ thuộc** vào việc xin được giấy phép: thư viện tự viết (mục 10), nên các nguồn
  `PERMISSION`/`UNVERIFIED` không chặn R1.
### 1.2. Bảng mô tả nguồn (bản 1 — giữ thông tin bằng chứng khoa học; cột "Bản quyền / giấy phép" và "Dùng cho sản phẩm thương mại?" đã được **thay thế bởi mục 1.1**, nếu khác nhau thì theo mục 1.1)

| # | Nguồn | Tổ chức / tác giả | Loại | Mức bằng chứng (tóm tắt) | Bản quyền / giấy phép | Dùng cho sản phẩm thương mại? | Cách dùng hợp lệ đề xuất | Xác minh |
|---|---|---|---|---|---|---|---|---|
| 1 | **WHO Caregiver Skills Training (CST)** — bộ 5 phần (Giới thiệu; Hướng dẫn thích ứng & triển khai; Hướng dẫn người tham gia nhóm; Hướng dẫn thăm nhà; Chăm sóc người chăm sóc), 2022; khóa e-learning OpenWHO | WHO | Chương trình (huấn luyện kỹ năng cho người chăm sóc, trẻ 2–9 tuổi có chậm phát triển/khuyết tật phát triển) | Có RCT tại nước thu nhập thấp–trung bình (ví dụ cluster RCT Pakistan, Hamdani 2021, n=540, trẻ 2–12 tuổi); đang tích lũy, chưa nên coi là bằng chứng mạnh cho mọi kết cục | **CC BY-NC-SA 3.0 IGO**: được sao chép, phân phối, chỉnh sửa **cho mục đích phi thương mại**, bản phái sinh phải dùng cùng giấy phép; không dùng logo WHO; bản dịch phải kèm tuyên bố miễn trừ của WHO; hình ảnh bên thứ ba có quyền riêng | **Không** sao chép/chuyển thể nội dung vào sản phẩm SaaS thu phí (điều khoản NC). Cần xin phép WHO nếu muốn dùng nội dung. Cần luật sư xác nhận | Chỉ **tham chiếu** (trích dẫn) và học **nguyên tắc chung** (lồng ghép vào sinh hoạt hằng ngày, tương tác chia sẻ, giao tiếp, kỹ năng sinh hoạt); tự viết nội dung riêng. Có thể giới thiệu phụ huynh tới khóa OpenWHO miễn phí bằng liên kết | [XM] giấy phép qua trích đoạn trang WHO/medbox |
| 2 | **NICE CG170** — Autism spectrum disorder in under 19s: support and management (2013, cập nhật 14/06/2021) | NICE (Anh) | Hướng dẫn lâm sàng | Khuyến nghị dựa trên tổng quan hệ thống; khuyến nghị can thiệp tâm lý xã hội tập trung vào giao tiếp xã hội (qua phụ huynh/giáo viên/bạn đồng trang lứa với trẻ mầm non), quản lý hành vi thách thức, cảnh báo không dùng một số can thiệp. NICE đã kiểm tra bằng chứng 2024 và có kế hoạch cập nhật phần can thiệp tâm lý xã hội | © NICE. Tái sử dụng tại Anh theo UK Open Content Licence; **ngoài Anh: không được dùng (trừ mục đích học tập cá nhân) nếu không có văn bản cho phép + hợp đồng cấp phép**; dùng cho **AI** cần xin phép riêng và có phí | **Không** tái bản/diễn giải chi tiết khuyến nghị trong sản phẩm tại VN khi chưa có giấy phép quốc tế của NICE. Không đưa văn bản NICE vào kho dữ liệu AI | Chỉ **trích dẫn** tên hướng dẫn + URL như nguồn tham khảo của chuyên gia biên soạn; nội dung thư viện tự viết. Cần luật sư xác nhận ranh giới "trích dẫn" | [XM] |
| 3 | **NICE CG128** — Autism spectrum disorder in under 19s: recognition, referral and diagnosis (2011, cập nhật 2017) | NICE | Hướng dẫn lâm sàng (nhận diện/chẩn đoán) | Không thuộc phạm vi sản phẩm | Như CG170 | Không dùng nội dung | **Chỉ để xác định ranh giới**: sản phẩm KHÔNG thực hiện nhận diện/sàng lọc/chẩn đoán (Hiến chương I). Không đưa tiêu chí chẩn đoán vào thư viện | [XM] (năm cập nhật 2017 [XM-1P]) |
| 4 | **NCAEP 2020** — Evidence-Based Practices for Children, Youth, and Young Adults with Autism (Steinbrenner, Hume, Odom và cộng sự); bài báo tương ứng J Autism Dev Disord 2021 (Hume et al., doi:10.1007/s10803-020-04844-2) | National Clearinghouse on Autism Evidence & Practice, FPG – UNC | **Danh mục thực hành dựa trên bằng chứng** (kho thực hành) | Tổng quan 972 bài (1990–2017), xác định **28 thực hành tập trung (focused intervention practices)** đạt tiêu chí EBP và 10 can thiệp có giáo trình (manualized) | Báo cáo ghi "©2020"; **không thấy giấy phép mở** trong trích đoạn → coi là "giữ mọi quyền". Bài báo JADD theo điều khoản nhà xuất bản | Dùng được ở mức **tham chiếu**: tên thực hành là thuật ngữ chuyên môn chung; có thể gắn nhãn "thực hành dựa trên bằng chứng: Gợi ý (Prompting) — NCAEP 2020" và trích dẫn. **Không** sao chép định nghĩa, bảng ma trận tuổi–kết cục, mô tả chi tiết | Trích dẫn + diễn giải bằng lời của chuyên gia; tự viết định nghĩa tiếng Việt | [XM] số liệu; [XM-1P] bản quyền |
| 5 | **AFIRM** — Autism Focused Intervention Resources & Modules (+ AFIRM for Toddlers, for Paraeducators) | FPG – UNC (khởi đầu do OSEP, Bộ GD Hoa Kỳ tài trợ 2014–2016) | Kho học liệu đào tạo về EBP (module online miễn phí, có tài liệu tải về) | Dựa trên danh mục NCAEP; là tài liệu đào tạo, không phải nghiên cứu gốc | **Chưa xác minh được** điều khoản sử dụng; tài liệu miễn phí cho cá nhân học tập, một số tài liệu "tải về và tùy chỉnh cho mục đích riêng" | **Không giả định được dùng thương mại.** Không nhúng/sao chép module, checklist thực hiện, bản tóm tắt | Khuyến nghị chuyên gia/giáo viên **tự học** AFIRM (liên kết ngoài); thư viện chỉ trích dẫn. Cần hỏi FPG nếu muốn dùng tài liệu | [XM] mô tả; [CXM] giấy phép |
| 6 | **Schreibman et al. 2015** — Naturalistic Developmental Behavioral Interventions (NDBI) | J Autism Dev Disord 45(8):2411–2428, doi:10.1007/s10803-015-2407-8 | Bài tổng quan/khung lý thuyết (định nghĩa họ phương pháp NDBI) | Bài bình duyệt, truy cập mở (PMC4513196); xác định đặc điểm chung NDBI: bối cảnh tự nhiên, chia sẻ quyền kiểm soát, hệ quả tự nhiên, dạy theo hướng dẫn của trẻ, dùng chiến lược hành vi | Truy cập mở; giấy phép cụ thể **chưa xác minh** (có thể CC BY — cần kiểm tra) | Ý tưởng/nguyên tắc khoa học: dùng được (ý tưởng không bị bảo hộ — cần luật sư xác nhận theo luật VN); sao chép văn bản: theo giấy phép bài | Trích dẫn + diễn giải nguyên tắc chung | [XM] thư mục; [CXM] giấy phép |
| 7 | **Sandbank et al. 2023** — Project AIM cập nhật (BMJ 383:e076733) | Nhóm Project AIM (UNC) | Tổng quan hệ thống & phân tích gộp | Trẻ tự kỷ < 8 tuổi: can thiệp hành vi có lợi cho giao tiếp xã hội (ES ≈ 0,36), can thiệp phát triển cải thiện giao tiếp xã hội trong tương tác với người chăm sóc, NDBI cải thiện đặc điểm cốt lõi; **phần lớn nghiên cứu chất lượng thấp**, theo dõi tác dụng bất lợi không đầy đủ | Điều khoản BMJ (bài truy cập mở; giấy phép cụ thể chưa xác minh) | Dùng làm căn cứ khoa học (trích dẫn) | Trích dẫn để ghi "mức bằng chứng" và "giới hạn" | [XM] qua tóm tắt PubMed |
| 8 | **Reichow et al. 2018** — Cochrane review EIBI (CD009260.pub3) | Cochrane | Tổng quan hệ thống | EIBI cho trẻ < 6 tuổi: bằng chứng **chất lượng thấp** về cải thiện hành vi thích ứng, IQ; **không có bằng chứng** (rất thấp) về giảm mức độ triệu chứng/hành vi vấn đề; 5 nghiên cứu, 219 trẻ, chỉ 1 RCT | © Cochrane/Wiley | Trích dẫn | Trích dẫn khi ghi giới hạn của tiếp cận ABA cường độ cao | [XM] |
| 9 | **ABA (Applied Behavior Analysis)** | Ngành khoa học hành vi; chứng chỉ hành nghề quốc tế (BCBA/RBT do BACB cấp) | **Phương pháp/khung khoa học** (không phải một sản phẩm) | Nhiều thực hành cụ thể (củng cố, gợi ý, phân tích nhiệm vụ, DTT…) đạt tiêu chí EBP của NCAEP; gói EIBI: bằng chứng chất lượng thấp (Cochrane 2018) | Nguyên lý khoa học không thuộc sở hữu ai; giáo trình/bộ công cụ cụ thể có bản quyền riêng | **Có**, ở mức nguyên lý và kỹ thuật chung (tự viết). Không tuyên bố "chương trình ABA" hay thay thế chuyên gia hành vi | Gắn thẻ kỹ thuật (củng cố, phân tích nhiệm vụ…) cho hoạt động; can thiệp hành vi thách thức (FBA) phải do chuyên gia có năng lực | [XM-1P] |
| 10 | **ESDM — Early Start Denver Model** (Rogers & Dawson; sách 2010, ấn bản 2 2025/2026; Curriculum Checklist ấn bản 2) | Rogers, Dawson; Guilford Press; đào tạo/chứng nhận qua UC Davis MIND Institute / ESDM | **Mô hình can thiệp (thuộc họ NDBI)** + **checklist chương trình độc quyền** | RCT Dawson 2010 (Pediatrics, n=48, 18–30 tháng): DQ tăng 17,6 vs 7,0 điểm sau 2 năm; RCT đa trung tâm Rogers 2019 (JAACAP, n=118): **lặp lại một phần** (ngôn ngữ), không khác biệt DQ, mức độ tự kỷ, hành vi thích ứng | Sách và **Curriculum Checklist © Guilford Press** (bán theo bộ booklet); danh xưng "ESDM certified therapist" yêu cầu quy trình chứng nhận (đọc manual, workshop, nộp video, đạt fidelity) | **Không** sao chép checklist, danh mục kỹ năng theo cấp độ, mẫu ghi chép; **không** quảng cáo sản phẩm "theo ESDM" hay "chuẩn ESDM" | Học nguyên tắc chung của NDBI (thường lệ hoạt động chung, theo dẫn dắt của trẻ, ảnh hưởng cảm xúc tích cực); trích dẫn bài báo RCT | [XM] |
| 11 | **NDBI** (họ phương pháp: ESDM, JASPER, PRT, Project ImPACT, EMT…) | Schreibman 2015 | Họ phương pháp | Sandbank 2023: NDBI có bằng chứng cải thiện đặc điểm cốt lõi; chất lượng nghiên cứu nhìn chung cần cải thiện | Khung lý thuyết: không độc quyền; từng chương trình có manual/bản quyền riêng | Có, ở mức nguyên tắc | Như mục 6 | [XM] |
| 12 | **TEACCH** (Structured TEACCHing) | UNC TEACCH Autism Program; TEACCH® là nhãn hiệu | Phương pháp/chương trình giáo dục có cấu trúc (lịch trình hình ảnh, tổ chức không gian, hệ thống công việc, cấu trúc trực quan) | NCAEP xếp TEACCH vào nhóm can thiệp có giáo trình (manualized) — [CXM] mức độ cụ thể; "Hỗ trợ trực quan" (Visual Supports) là EBP độc lập | Nhãn hiệu đăng ký ®; chứng nhận Practitioner / Advanced Consultant (hiệu lực 3 năm) | **Không** dùng tên "TEACCH" để quảng bá sản phẩm hoặc gọi hoạt động là "TEACCH" khi chưa có chứng nhận/được phép | Dùng **ý tưởng chung** "hỗ trợ trực quan", "lịch trình hình ảnh", "cấu trúc môi trường" và gắn thẻ EBP "Hỗ trợ trực quan (NCAEP 2020)" | [XM] chứng nhận |
| 13 | **PEP-3** (Psychoeducational Profile, 3rd ed., Schopler et al. 2005) | PRO-ED | **Công cụ đánh giá** chuẩn hóa (6 tháng–7 tuổi) | Có chuẩn (norm) Hoa Kỳ 2002–2003; chưa có chuẩn hóa VN — [CXM] | © PRO-ED; bộ kit thương mại (~709 USD) | **Không** sao chép mục test, thang, biểu mẫu; không số hóa | Hệ thống chỉ cho phép ghi "tên công cụ + kết quả" khi chuyên gia dùng bản có bản quyền (đã có ở 002 ExternalAssessmentRecord) | [XM] |
| 14 | **AAC** (Giao tiếp tăng cường và thay thế) — bao gồm hệ thống có trợ giúp (thẻ hình, thiết bị tạo giọng nói) | Lĩnh vực chuyên môn (ASHA, NCAEP) | Nhóm phương pháp/công cụ hỗ trợ giao tiếp | AAC là EBP mới trong NCAEP 2020; Ganz et al. 2012 (JADD 42(1):60–74, 24 nghiên cứu đơn ca): hiệu quả mạnh với PECS và thiết bị tạo giọng nói, yếu hơn với hệ thống hình khác (đa số nghiên cứu đơn ca, mẫu nhỏ) | Khái niệm chung không độc quyền; **bộ ký hiệu hình** (PCS/Boardmaker, SymbolStix…) và phần mềm AAC thường có bản quyền [CXM] | Có, ở mức khái niệm; ký hiệu hình phải dùng bộ có giấy phép phù hợp (ví dụ bộ ký hiệu mở — cần kiểm tra giấy phép riêng) hoặc tự vẽ/ảnh thật | Hoạt động mô tả "dùng thẻ hình/ảnh thật/thiết bị theo hệ thống trẻ đang dùng"; không cung cấp bộ ký hiệu thương mại | [XM] bằng chứng; [CXM] ký hiệu |
| 15 | **PECS** (Picture Exchange Communication System; Bondy & Frost, 1985, Delaware Autism Program) | Pyramid Educational Consultants; PECS® là nhãn hiệu | **Chương trình/giao thức AAC có giáo trình** (6 giai đoạn) | Ganz 2012: IRD ≈ 0,99 cho PECS (giao tiếp mục tiêu); hiệu quả lên lời nói/hành vi không mục tiêu: khiêm tốn hoặc chưa chắc chắn | Nhãn hiệu ®/™; manual, đào tạo, chứng nhận thương mại | **Không** dùng tên "PECS", không mô tả lại giao thức 6 giai đoạn chi tiết, không bán/phát hành "bài PECS" | Chỉ ghi "trao đổi tranh/thẻ hình" ở mức chung; nếu trẻ đã dùng PECS do người được đào tạo triển khai, hệ thống cho phép ghi "phương thức giao tiếp: PECS (do chuyên gia chỉ định)" như dữ liệu, không như nội dung | [XM] nguồn gốc; [CXM] đăng ký nhãn hiệu tại VN |
| 16 | **Verbal Behavior (VB)** — phân tích hành vi ngôn ngữ (Skinner 1957); các khái niệm mand/tact/echoic/intraverbal | Khoa học hành vi | Khung lý thuyết/phương pháp | Bằng chứng thông qua các thực hành ABA cấu thành; ít RCT riêng [CXM] | Lý thuyết khoa học không độc quyền | Có ở mức khái niệm (ví dụ "yêu cầu" = chức năng mand) | Dùng khái niệm chức năng giao tiếp (yêu cầu, gọi tên, đáp lời, bắt chước âm) — tự viết | [CXM] |
| 17 | **VB-MAPP** (Sundberg 2008; ấn bản 2 2014) | AVB Press | **Công cụ đánh giá theo tiêu chí, có bản quyền** (170 mốc, 16 lĩnh vực, 3 cấp 0–18/18–30/30–48 tháng; đánh giá rào cản; chuyển tiếp; phân tích nhiệm vụ ~1000+ bước; hướng dẫn chọn mục tiêu IEP) | Bằng chứng tâm trắc độc lập còn hạn chế; cần người dùng hiểu phân tích hành vi | © AVB Press (thông báo bản quyền cụ thể [CXM]) | **Không** sao chép mốc, danh mục kỹ năng, thứ tự, mã, cấp độ, biểu mẫu; không tạo "bản tương đương" bám theo cấu trúc 16 lĩnh vực × 3 cấp | Chỉ ghi nhận "tên công cụ + kết quả" do chuyên gia dùng bản hợp pháp; thư viện **không** ánh xạ mục tiêu sang mã VB-MAPP | [XM] mô tả; [CXM] điều khoản |
| 18 | **ABLLS-R** (Partington 2006; bản 3.2 ~2010) | Behavior Analysts, Inc. (phân phối: WPS…) | **Công cụ đánh giá/hệ thống theo dõi kỹ năng có bản quyền** | Bằng chứng tâm trắc độc lập hạn chế [CXM] | © Behavior Analysts, Inc. | **Không** sao chép danh mục kỹ năng, mã chữ–số, tiêu chí chấm | Như VB-MAPP | [XM] nhà xuất bản; [CXM] điều khoản |
| 19 | **CDC Developmental Milestones** ("Learn the Signs. Act Early.", bản sửa 2022; Zubler et al., Pediatrics 2022) | CDC / AAP | Công cụ theo dõi phát triển (giám sát, không phải chẩn đoán) | Mốc dựa trên bằng chứng + đồng thuận chuyên gia (mốc mà ≥75% trẻ đạt) | Tài liệu chính phủ Hoa Kỳ — **điều khoản tái sử dụng chưa xác minh**; bài Pediatrics © AAP | Chưa khẳng định được; nên chỉ tham chiếu | Tham chiếu để chuyên gia hiểu trình tự phát triển điển hình khi viết "kỹ năng nền"; **không** dùng mốc để gắn nhãn chậm/bình thường cho trẻ (tránh chẩn đoán) | [XM-1P] |
| 20 | **Thông tư 03/2018/TT-BGDĐT** — Quy định về giáo dục hòa nhập đối với người khuyết tật (ban hành 29/01/2018, hiệu lực 16/03/2018; có sửa đổi theo Thông tư 10/2025/TT-BGDĐT) | Bộ GD&ĐT | Văn bản pháp quy (bối cảnh VN) | — | Văn bản quy phạm pháp luật (không thuộc đối tượng bảo hộ quyền tác giả — cần luật sư xác nhận) | Có (tham chiếu thuật ngữ "kế hoạch giáo dục cá nhân") | Đối chiếu thuật ngữ, trường thông tin IEP; cần chuyên gia/luật sư xác nhận điều khoản cụ thể và tình trạng hiệu lực | [XM-1P] (chưa đọc nguyên văn điều về KHGDCN) |
| 21 | **S-Edu và các nền tảng thương mại** (Luca Education, CentralReach…) | Doanh nghiệp | Sản phẩm thương mại | — | Độc quyền | **Không** (Hiến chương IV) | Không tham khảo nội dung thư viện; không sao chép cấu trúc danh mục | — |

### 1.3. Danh sách 28 thực hành dựa trên bằng chứng (Hume et al. 2021 — CC BY 4.0; cùng dữ liệu NCAEP 2020) — dùng làm **thẻ gắn** cho hoạt động

> **Bản 2:** nguồn trích dẫn cho danh mục này là Hume et al. (2021), doi:10.1007/s10803-020-04844-2 — **CC BY 4.0**
> (mục 1.1 dòng 6), cùng 28 thực hành với báo cáo NCAEP 2020; được dịch/chỉnh sửa/dùng thương mại với ghi công. Bản đính
> chính 2022 (PMC11972181) dùng tên "Ayres Sensory Integration® (ASI®)" — nhãn hiệu, chỉ dùng làm thẻ tham chiếu. Danh
> sách dưới đây đã đối chiếu **một phần** qua kết quả tìm kiếm; **cần đối chiếu toàn văn Hume 2021** (bảng định nghĩa)
> khi host được phép, trước khi đưa vào danh mục hệ thống. Tên tiếng Việt là đề xuất
> dịch, cần chuyên gia thống nhất thuật ngữ. Mã là mã nội bộ đề xuất của sản phẩm, **không phải** mã của NCAEP.

| Mã nội bộ đề xuất | Thực hành (EN) | Đề xuất tên tiếng Việt |
|---|---|---|
| EBP-ABI | Antecedent-Based Intervention | Can thiệp dựa trên tiền đề (điều chỉnh trước hành vi) |
| EBP-AAC | Augmentative & Alternative Communication | Giao tiếp tăng cường và thay thế |
| EBP-BMI | Behavioral Momentum Intervention | Tạo đà hành vi |
| EBP-CBIS | Cognitive Behavioral/Instructional Strategies | Chiến lược nhận thức – hành vi |
| EBP-DR | Differential Reinforcement | Củng cố có phân biệt |
| EBP-DI | Direct Instruction | Dạy học trực tiếp |
| EBP-DTT | Discrete Trial Training | Dạy thử nghiệm riêng lẻ (DTT) |
| EBP-EXM | Exercise & Movement | Vận động và thể dục |
| EBP-EXT | Extinction | Dập tắt (chỉ chuyên gia hành vi chỉ định) |
| EBP-FBA | Functional Behavioral Assessment | Đánh giá chức năng hành vi (chỉ chuyên gia) |
| EBP-FCT | Functional Communication Training | Dạy giao tiếp chức năng |
| EBP-MD | Modeling | Làm mẫu |
| EBP-MMI | Music-Mediated Intervention | Can thiệp qua âm nhạc |
| EBP-NI | Naturalistic Intervention | Can thiệp trong bối cảnh tự nhiên |
| EBP-PII | Parent-Implemented Intervention | Can thiệp do cha mẹ thực hiện |
| EBP-PBII | Peer-Based Instruction & Intervention | Dạy/can thiệp qua bạn đồng trang lứa |
| EBP-PP | Prompting | Gợi ý (nhắc) |
| EBP-R | Reinforcement | Củng cố |
| EBP-RIR | Response Interruption/Redirection | Ngắt và chuyển hướng phản ứng |
| EBP-SM | Self-Management | Tự quản lý |
| EBP-ASI | Ayres Sensory Integration® | Tích hợp cảm giác Ayres® (chỉ nhà trị liệu hoạt động được đào tạo; nhãn hiệu) |
| EBP-SN | Social Narratives | Câu chuyện xã hội |
| EBP-SST | Social Skills Training | Huấn luyện kỹ năng xã hội |
| EBP-TA | Task Analysis | Phân tích nhiệm vụ |
| EBP-TAII | Technology-Aided Instruction & Intervention | Dạy/can thiệp có hỗ trợ công nghệ |
| EBP-TD | Time Delay | Trì hoãn thời gian (giảm dần gợi ý) |
| EBP-VM | Video Modeling | Làm mẫu qua video |
| EBP-VS | Visual Supports | Hỗ trợ trực quan |

Ghi chú: tiêu chí EBP của NCAEP (theo hiểu biết, [CXM]): ≥ 2 nghiên cứu nhóm chất lượng cao từ ≥ 2 nhóm nghiên cứu,
hoặc ≥ 5 nghiên cứu đơn ca từ ≥ 3 nhóm với tổng ≥ 20 người tham gia, hoặc kết hợp 1 nhóm + 3 đơn ca. "Đạt tiêu chí
EBP" **không** có nghĩa là hiệu quả với mọi trẻ, mọi độ tuổi, mọi kết cục — bảng ma trận tuổi × kết cục trong báo cáo
gốc phải được chuyên gia tra cứu khi gắn thẻ.

---

## 2. Phân biệt phương pháp, chương trình, công cụ đánh giá, danh mục thực hành

| Khái niệm | Định nghĩa dùng trong sản phẩm | Ví dụ | Hệ quả thiết kế cho 003 |
|---|---|---|---|
| **Phương pháp / khung lý thuyết** | Nguyên lý khoa học về cách dạy/học; không thuộc sở hữu riêng | ABA, Verbal Behavior (lý thuyết), NDBI (họ), AAC (khái niệm) | Có thể dùng làm **thẻ phương pháp** cho hoạt động; nội dung tự viết |
| **Thực hành tập trung (focused practice)** | Kỹ thuật cụ thể, có thể dạy và đo độ trung thành | Gợi ý, củng cố, phân tích nhiệm vụ, hỗ trợ trực quan, làm mẫu qua video | Danh mục **EBP tag** (mục 1.3) gắn vào hoạt động, kèm trích dẫn NCAEP |
| **Mô hình can thiệp toàn diện / chương trình có giáo trình** | Gói can thiệp có manual, cường độ, đào tạo, thường có chứng nhận và tài liệu độc quyền | ESDM, PECS, TEACCH, WHO CST, EIBI (theo mô hình cụ thể) | **Không** tái tạo chương trình; chỉ học nguyên tắc chung. Không gắn nhãn "theo chương trình X". Có thể ghi nhận ở hồ sơ trẻ rằng trẻ đang tham gia chương trình X (dữ liệu, không phải nội dung) |
| **Công cụ đánh giá** | Bộ mục test/mốc + quy trình chấm, có bản quyền, thường cần trình độ người dùng | VB-MAPP, ABLLS-R, PEP-3, ESDM Curriculum Checklist (vừa là công cụ đánh giá vừa là chương trình) | Thư viện **không** chứa mục test; **không** ánh xạ mục tiêu sang mã công cụ. Đánh giá đầu vào (004) dùng thang mức hỗ trợ chung (D-18) và mô tả quan sát, không phải điểm chuẩn hóa |
| **Danh mục thực hành / kho tài liệu** | Tổng hợp bằng chứng về các thực hành | NCAEP 2020, AFIRM (học liệu), Cochrane, Project AIM | Nguồn **trích dẫn** cho trường "nguồn khoa học" và "mức bằng chứng" |
| **Hướng dẫn lâm sàng** | Khuyến nghị cho hệ thống y tế/giáo dục | NICE CG170, CG128 | Tham chiếu ranh giới (không chẩn đoán, can thiệp cần đánh giá và theo dõi); không tái bản |

**Ví dụ cụ thể:**
- ESDM = *mô hình can thiệp* (họ NDBI) **+** *Curriculum Checklist* độc quyền của Guilford. Sản phẩm có thể áp dụng
  nguyên tắc chung của NDBI (Schreibman 2015) nhưng không được sao chép checklist hay gọi nội dung là "ESDM".
- VB-MAPP/ABLLS-R = *công cụ đánh giá có bản quyền*; khái niệm Verbal Behavior (mand, tact…) là lý thuyết dùng được.
- NCAEP/AFIRM = *danh mục thực hành*; dùng tên thực hành làm thẻ và trích dẫn, không sao chép học liệu.
- PECS = *giao thức AAC thương mại, nhãn hiệu*; AAC = *khái niệm chung*.

---

## 3. Đề xuất taxonomy kỹ năng

### 3.1. Nguyên tắc

1. **Tự xây dựng**, theo trình tự phát triển chung được mô tả trong y văn công khai; **không** dùng cấu trúc, tên
   lĩnh vực, thứ tự, mã của VB-MAPP (16 lĩnh vực × 3 cấp), ABLLS-R (mã chữ–số), ESDM Checklist (lĩnh vực × cấp độ),
   PEP-3 hay S-Edu.
2. Cấp bậc theo FR-020/PB-003-01: **Lĩnh vực (SkillDomain) → Nhóm kỹ năng (SkillGroup) → Kỹ năng (Skill) → Mục tiêu
   (GoalTemplate) → Hoạt động (Activity) → Tiêu chí (MeasurementCriterion)**.
3. **Mã ổn định, không tái sử dụng**: mã không mang ngữ nghĩa thứ tự phát triển (tránh ngầm định "cấp độ"); mã đã
   cấp không bao giờ đổi nghĩa; kỹ năng ngừng dùng → trạng thái "Ngừng", không xóa, không cấp lại mã.
4. **Ánh xạ 1 lĩnh vực chính + 0..n lĩnh vực phụ** sang DevelopmentDomain của 002 (nhiều kỹ năng liên lĩnh vực, ví dụ
   chú ý chung thuộc cả Giao tiếp và Tương tác xã hội).
5. **Không gắn độ tuổi làm điều kiện cứng**: dùng "mức phát triển tham khảo" (ví dụ "thường xuất hiện ở giai đoạn
   tiền ngôn ngữ") để lọc, không phải để kết luận trẻ chậm hay không (Hiến chương I).
6. Danh mục **toàn hệ thống** (thư viện chung) + **thư viện riêng của tổ chức** (FR-023) dùng chung taxonomy; tổ
   chức có thể thêm kỹ năng riêng với tiền tố mã của tổ chức (không đụng mã hệ thống).

### 3.2. Đề xuất định dạng mã

| Cấp | Định dạng | Ví dụ | Ghi chú |
|---|---|---|---|
| DevelopmentDomain (002) | Mã chữ in hoa **đã chốt** ở 002 data-model | `COMMUNICATION` | 003 chỉ tham chiếu FK `development_domains.code` |
| Tiền tố lĩnh vực (003) | 3 chữ cái | `COM` | Bản 2: chỉ là tiền tố mã, ánh xạ cố định 1–1 với mã 002; **không** tách bảng SkillDomain (mục 11.1) |
| SkillGroup | `<domain>.<2–4 chữ>` | `COM.REQ` | |
| Skill | `<group>.<3 số>` | `COM.REQ.001` | Số tuần tự cấp phát, không biểu thị thứ tự phát triển |
| GoalTemplate | `G-<skill>-<2 số>` | `G-COM.REQ.001-01` | Một kỹ năng có nhiều mẫu mục tiêu (mức độ/bối cảnh khác) |
| Activity | `A-<4 số>` | `A-0007` | Hoạt động có thể phục vụ nhiều kỹ năng |
| Thư viện riêng tổ chức | thêm tiền tố `ORG-` + mã ngắn tổ chức | `ORG-XYZ.COM.REQ.501` | Tránh va chạm mã hệ thống |
| Phiên bản | tách khỏi mã: `code` + `version` (số nguyên tăng) | `G-COM.REQ.001-01 v3` | Phiên bản đã duyệt bất biến (Hiến chương IX) |

### 3.3. Ánh xạ với 9 lĩnh vực DevelopmentDomain (002 FR-038) và cây đề xuất

> Mã DevelopmentDomain: **đã chốt** ở `specs/002-student-profile/data-model.md` (bảng `development_domains`) — trùng
> với cột dưới. Cột "SkillDomain 003" của bản 1 nay chỉ là tiền tố hiển thị (mục 11.1), không phải bảng riêng.

| DevelopmentDomain (002) | Mã DD (đã chốt ở 002) | Tiền tố 003 | Nhóm kỹ năng (SkillGroup) đề xuất — ví dụ kỹ năng |
|---|---|---|---|
| Giao tiếp và ngôn ngữ | `COMMUNICATION` | `COM` | `COM.PRE` Giao tiếp tiền ngôn ngữ (dùng cử chỉ, chỉ tay, giao tiếp bằng mắt có chức năng) · `COM.REC` Hiểu ngôn ngữ (làm theo chỉ dẫn 1 bước, nhận biết tên đồ vật/người quen) · `COM.REQ` Yêu cầu (đồ vật, hành động, giúp đỡ, nghỉ) · `COM.LAB` Gọi tên/bình luận · `COM.IMV` Bắt chước âm/từ · `COM.CNV` Đối đáp và hội thoại (trả lời câu hỏi đơn giản, luân phiên lượt lời) · `COM.AAC` Sử dụng phương thức thay thế (thẻ hình, thiết bị) |
| Tương tác xã hội | `SOCIAL_INTERACTION` | `SOC` | `SOC.JA` Chú ý chung (đáp ứng/khởi xướng) · `SOC.RSP` Đáp ứng xã hội (đáp lại khi gọi tên, chào hỏi) · `SOC.TURN` Luân phiên trong tương tác · `SOC.PEER` Tương tác với bạn · `SOC.EMO` Nhận biết cảm xúc người khác |
| Chơi và tham gia hoạt động | `PLAY_ENGAGEMENT` | `PLY` | `PLY.EXP` Chơi khám phá/chức năng với đồ vật · `PLY.CON` Chơi xây dựng · `PLY.SYM` Chơi giả vờ · `PLY.SOC` Chơi cùng người khác (song song → hợp tác) · `PLY.ENG` Duy trì tham gia hoạt động (thời lượng, chuyển hoạt động) |
| Tự phục vụ | `SELF_CARE` | `SLF` | `SLF.EAT` Ăn uống · `SLF.DRS` Mặc/cởi đồ · `SLF.HYG` Vệ sinh cá nhân (rửa tay, đánh răng) · `SLF.TOI` Đi vệ sinh · `SLF.SLP` Thói quen ngủ/nghỉ (chỉ ghi nhận, không can thiệp y khoa) |
| Vận động | `MOTOR` | `MOT` | `MOT.GRS` Vận động thô (đi, chạy, nhảy, ném bắt) · `MOT.FIN` Vận động tinh (nhặt, xâu, cầm bút) · `MOT.VMI` Phối hợp tay–mắt · `MOT.ORL` Vận động miệng **(chỉ ghi nhận; can thiệp do nhà trị liệu ngôn ngữ/hoạt động)** |
| Kỹ năng học tập | `LEARNING_SKILLS` | `LRN` | `LRN.RDY` Kỹ năng sẵn sàng học (ngồi, chú ý vào nhiệm vụ, chờ) · `LRN.IMI` Bắt chước vận động/hành động với đồ vật · `LRN.MTC` Ghép cặp/phân loại · `LRN.PRE` Tiền học đường (màu, hình, số lượng, chữ cái) · `LRN.ACA` Học đường cơ bản (đọc, viết, toán đầu tiểu học) |
| Điều hòa cảm xúc | `EMOTION_REGULATION` | `EMO` | `EMO.ID` Nhận biết và gọi tên cảm xúc bản thân · `EMO.CPE` Sử dụng chiến lược bình tĩnh · `EMO.TOL` Chịu đựng chờ đợi/thay đổi/từ chối · `EMO.HLP` Xin giúp đỡ/xin nghỉ thay cho hành vi thách thức (liên quan FCT — **cần chuyên gia**) |
| Khả năng thích nghi | `ADAPTIVE` | `ADP` | `ADP.RTN` Theo thói quen/lịch trình · `ADP.TRN` Chuyển tiếp giữa hoạt động/môi trường · `ADP.SAF` An toàn cơ bản (dừng khi được gọi, nắm tay khi qua đường) · `ADP.CMU` Kỹ năng cộng đồng (theo bối cảnh VN: chợ, siêu thị, xe buýt) · `ADP.HOM` Tham gia việc nhà đơn giản |
| Nhu cầu hỗ trợ cảm giác | `SENSORY` | `SEN` | `SEN.TOL` Tham gia hoạt động có đầu vào cảm giác (âm thanh, chạm, kết cấu thức ăn) với hỗ trợ · `SEN.SLF` Tự nhận biết và yêu cầu điều chỉnh môi trường (giảm âm thanh, xin không gian yên tĩnh). **Lưu ý:** lĩnh vực này chủ yếu là *nhu cầu hỗ trợ* (điều chỉnh môi trường), không phải "kỹ năng cần dạy"; can thiệp cảm giác chuyên sâu (ASI®) chỉ do nhà trị liệu hoạt động được đào tạo — khuyến nghị bản R1 chỉ có mục tiêu tự vận động/yêu cầu điều chỉnh và hướng dẫn điều chỉnh môi trường |

Kích thước ban đầu đề xuất: 9 lĩnh vực, ~40 nhóm, ~150–250 kỹ năng, ~100–150 mẫu mục tiêu (khớp ước tính D-09), ~80–120
hoạt động. Danh sách kỹ năng chi tiết phải do chuyên gia biên soạn (D-09), không do AI.

### 3.4. Thuộc tính của Skill (đề xuất)

`code`, `name_vi`, `description_vi`, `primary_development_domain`, `secondary_development_domains[]`,
`prerequisite_skill_codes[]` (kỹ năng nền — phục vụ FR-025 "tìm theo kỹ năng nền" và gợi ý theo quy tắc ở 004),
`developmental_stage_hint` (văn bản/khoảng tham khảo, không phải điều kiện), `status`, `version`, `sources[]`.

---

## 4. Đề xuất cấu trúc mục tiêu giáo dục

### 4.1. Chuẩn viết

- **ABCD** (Audience – Behavior – Condition – Degree) và **SMART** (cụ thể, đo được, khả thi, phù hợp, có thời hạn):
  khung viết mục tiêu phổ biến trong giáo dục đặc biệt/IEP (nguồn gốc: Mager, *Preparing Instructional Objectives* —
  [CXM] năm ấn bản). Đây là kiến thức sư phạm chung, không độc quyền.
- **Bối cảnh VN**: Thông tư 03/2018/TT-BGDĐT dùng khái niệm "kế hoạch giáo dục cá nhân" cho người khuyết tật học hòa
  nhập — cần chuyên gia đối chiếu nguyên văn điều khoản để thống nhất tên trường và thuật ngữ (ví dụ "mục tiêu dài
  hạn/ngắn hạn", "biện pháp", "người thực hiện", "đánh giá").
- **Tách hai lớp**: (a) **GoalTemplate** trong thư viện 003 (mẫu, có chỗ trống tham số); (b) **IEP Goal** cụ thể cho
  từng trẻ ở 004 (điền giá trị, người phụ trách, lịch đánh giá). 003 không chứa dữ liệu trẻ.

### 4.2. Các trường của GoalTemplate (ánh xạ 14 trường FR-021)

| Trường | Bắt buộc | Mô tả | Ánh xạ FR-021 |
|---|---|---|---|
| `code`, `version` | ✔ | Mã ổn định + phiên bản | Mã mục tiêu, Phiên bản |
| `skill_code` → lĩnh vực | ✔ | Kỹ năng (suy ra lĩnh vực chính/phụ) | Lĩnh vực phát triển |
| `title_vi` | ✔ | Tên ngắn | Mô tả |
| `observable_behavior` (B) | ✔ | Hành vi **quan sát được, đếm/đo được**; động từ hành động (chỉ, đưa, nói, đặt, làm theo) — cấm động từ mơ hồ ("hiểu", "biết", "nhận thức") | Mô tả |
| `condition` (C) | ✔ | Bối cảnh, vật liệu, chỉ dẫn, người tham gia ("khi người lớn đưa ra 2 lựa chọn…") | Điều kiện áp dụng |
| `support_level_target` | ✔ | Mức hỗ trợ mục tiêu theo **thang D-18** (Độc lập · Gợi ý lời nói · Gợi ý cử chỉ/hình ảnh · Làm mẫu · Hỗ trợ thể chất) | Phương pháp hỗ trợ |
| `mastery_criterion` (D) | ✔ | Ví dụ "≥ 80% cơ hội, trong 3 buổi liên tiếp" — **tham số mặc định do chuyên gia chốt**; 004 cho phép chỉnh theo trẻ | Tiêu chí đạt mục tiêu |
| `measurement_method` | ✔ | Một loại chỉ số chính (mục 6) + cách ghi | Phương pháp đo lường |
| `generalization` | ✔ | Khái quát hóa: ≥ 2 người, ≥ 2 bối cảnh/vật liệu (trung tâm + gia đình) | (bổ sung) |
| `maintenance` | ✔ | Duy trì: kiểm tra lại sau 2–4 tuần không dạy trực tiếp (tham số) | (bổ sung) |
| `prerequisite_skill_codes[]` | ✔ (có thể rỗng) | Kỹ năng nền | Kỹ năng nền cần thiết |
| `applicability` | ✔ | Điều kiện áp dụng/không áp dụng (ví dụ "trẻ dùng phương thức giao tiếp bất kỳ — lời nói, cử chỉ, thẻ hình, thiết bị") | Điều kiện áp dụng |
| `suggested_activity_codes[]` | – | Hoạt động đề xuất | Hoạt động đề xuất |
| `materials` | – | Giáo cụ cần thiết | Giáo cụ cần thiết |
| `support_strategies` + `ebp_tags[]` | ✔ | Chiến lược hỗ trợ + thẻ EBP (mục 1.3) | Phương pháp hỗ trợ |
| `sources[]` + `evidence_level` | ✔ | Nguồn (tên, tác giả, năm, URL/DOI) + mức bằng chứng (mục 11.10) | Nguồn khoa học |
| `safety_notes` | ✔ (có thể "Không có lưu ý đặc biệt") | Lưu ý an toàn | Lưu ý an toàn |
| `limitations` | ✔ | Giới hạn sử dụng (Hiến chương IV) | (bổ sung) |
| `review_status`, `author`, `reviewer`, `approved_at` | ✔ | Nháp → Chờ duyệt → Đã duyệt → Ngừng → Lưu trữ | Trạng thái kiểm định |
| `family_friendly_text` | – | Câu diễn đạt dễ hiểu cho phụ huynh (chỉ hiển thị sau khi duyệt, R3) | (bổ sung, phục vụ 009) |

### 4.3. Mẫu câu mục tiêu (template)

> "Khi **{điều kiện}**, trẻ sẽ **{hành vi quan sát được}** với **{mức hỗ trợ}**, đạt **{tiêu chí}** trong **{số buổi}
> buổi liên tiếp**, với ít nhất **{số người}** người và **{số bối cảnh}** bối cảnh."

Thời hạn (SMART-T) đặt ở IEP (004), không ở thư viện. Giá trị trong `{}` là tham số có mặc định do chuyên gia chốt.

### 4.4. Quy tắc kiểm tra tự động (gợi ý cho plan, không phải AI)

- Hành vi không chứa danh sách động từ mơ hồ (danh mục do chuyên gia duyệt).
- Phải có đủ: hành vi, điều kiện, mức hỗ trợ, tiêu chí, chỉ số đo, ít nhất 1 nguồn, mức bằng chứng.
- Tiêu chí phải tương thích với loại chỉ số (ví dụ "%" chỉ đi với chỉ số tỷ lệ đúng).

---

## 5. Đề xuất cấu trúc hoạt động (ánh xạ 11 trường FR-022)

| Trường | Bắt buộc | Mô tả | Ánh xạ FR-022 |
|---|---|---|---|
| `code`, `version`, `title_vi` | ✔ | | |
| `purpose` | ✔ | Mục đích ngắn (1–2 câu) | Mô tả |
| `skill_codes[]` / `goal_template_codes[]` | ✔ | Kỹ năng và mẫu mục tiêu liên quan | Mục tiêu giáo dục |
| `developmental_stage_hint` | – | Mức phát triển tham khảo (không phải giới hạn tuổi cứng); khoảng tuổi phục vụ 18 tháng–12 tuổi | Điều kiện áp dụng |
| `materials[]` + `material_tags[]` | ✔ | Vật liệu, ưu tiên đồ dùng sẵn có tại VN (đồ chơi gia đình, đồ bếp an toàn, tranh ảnh tự chụp) | Dụng cụ |
| `duration_minutes` | ✔ | Thời lượng tham khảo | Thời lượng tham khảo |
| `steps[]` | ✔ | Các bước thực hiện (đánh số, mỗi bước 1 hành động) | Hướng dẫn thực hiện |
| `difficulty_adjustment` | ✔ | Làm dễ hơn / khó hơn | Cách điều chỉnh độ khó |
| `support_strategies` | ✔ | Cách hỗ trợ theo thang D-18, cách giảm dần gợi ý | Cách hỗ trợ trẻ |
| `interest_adaptation` | ✔ | Điều chỉnh theo **nhóm sở thích** (đồ vật, hoạt động, nhân vật/chủ đề, giác quan — khớp 002 FR-039) | (phục vụ FR-025 "sở thích") |
| `support_need_tags[]` | – | Nhu cầu hỗ trợ phù hợp (ví dụ: chưa có lời nói, nhạy cảm âm thanh, cần vận động) | (phục vụ FR-025 "nhu cầu hỗ trợ") |
| `ebp_tags[]` | ✔ | Thực hành dựa trên bằng chứng (mục 1.3) | Điều kiện áp dụng/nguồn |
| `data_recording` | ✔ | Cách ghi kết quả (liên kết chỉ số mục 6) | Phương pháp ghi nhận kết quả |
| `settings[]` | ✔ | `CENTER_1_1`, `CENTER_GROUP`, `HOME` (cờ "phù hợp tại nhà" — FR-022/FR-083) | Điều kiện áp dụng |
| `home_guidance_vi` | nếu `HOME` | Hướng dẫn ngắn cho phụ huynh, ngôn ngữ dễ hiểu | (phục vụ 009) |
| `safety_notes` | ✔ | Nguy cơ hóc, nước nóng, vật sắc, dị ứng thực phẩm, giám sát | Lưu ý an toàn |
| `contraindications` | – | Khi nào không dùng / dừng (trẻ quá tải, có dấu hiệu khó chịu) | Điều kiện áp dụng |
| `sources[]`, `evidence_level` | ✔ | | |
| `review_status`, `author`, `reviewer` | ✔ | | Người kiểm định |

---

## 6. Đề xuất tiêu chí đo lường và cách ghi nhận đơn giản

### 6.1. Loại chỉ số (MeasurementType)

| Mã | Chỉ số | Dùng khi | Cách ghi trên điện thoại (≤ vài chạm) | Tiêu chí đạt ví dụ | Lưu ý |
|---|---|---|---|---|---|
| `TRIAL_PERCENT` | Tỷ lệ đúng trên số cơ hội | Kỹ năng có cơ hội rõ ràng (làm theo chỉ dẫn, gọi tên) | Nút ✔ / ✘ cho mỗi cơ hội (hoặc nhập "đúng x/ tổng y") | ≥ 80% trong 3 buổi liên tiếp | Cần ≥ 5 cơ hội/buổi để % có ý nghĩa (tham số chuyên gia chốt) |
| `FREQUENCY` | Số lần (đếm) | Hành vi tự phát (khởi xướng yêu cầu, chào) | Nút "+1" | ≥ 5 lần/buổi 30 phút | Chuẩn hóa theo thời lượng buổi → tần suất/thời gian (`RATE`) |
| `PROMPT_LEVEL` | Mức hỗ trợ cao nhất/điển hình cần dùng | Kỹ năng đang giảm dần hỗ trợ | Chọn 1 trong 5 mức D-18 | Độc lập ở ≥ 80% cơ hội | Là chỉ số cốt lõi của sản phẩm; thống nhất với 005/007 |
| `TASK_ANALYSIS` | % bước thực hiện độc lập trong chuỗi | Kỹ năng nhiều bước (rửa tay, mặc áo) | Danh sách bước, chạm để đánh dấu mức hỗ trợ từng bước | 100% bước độc lập trong 3 lần liên tiếp | Các bước do thư viện định nghĩa |
| `DURATION` | Thời lượng | Duy trì tham gia, chờ đợi | Đồng hồ bấm Bắt đầu/Dừng | Tham gia ≥ 5 phút | |
| `LATENCY` | Độ trễ từ chỉ dẫn đến phản ứng | Đáp ứng khi gọi tên, chuyển hoạt động | Đồng hồ hoặc chọn khoảng (≤ 3 giây / 3–10 / > 10) | Phản ứng trong ≤ 5 giây ở 4/5 cơ hội | Dạng chọn khoảng nhanh hơn bấm giờ |
| `GENERALIZATION` | Thực hiện với người/bối cảnh/vật liệu mới | Kiểm tra khái quát | Đánh dấu "người mới / nơi mới / đồ vật mới" + đạt/chưa | Đạt ở ≥ 2 người và ≥ 2 bối cảnh | Kết hợp ghi nhận phụ huynh (R3, có nhãn nguồn) |
| `MAINTENANCE` | Kiểm tra duy trì | Sau khi đạt | Nhắc lịch kiểm tra (004) + đạt/chưa | Vẫn đạt sau 2–4 tuần | |
| `QUALITATIVE` | Ghi chú mô tả | Bổ sung | Văn bản/giọng nói (006) | — | Không thay thế chỉ số định lượng |

### 6.2. Nguyên tắc ghi nhận cho giáo viên (khớp Hiến chương V và 005)

- Mỗi mục tiêu có **một chỉ số chính** (tránh ghi nhiều loại cùng lúc); chỉ số chính do thư viện đề xuất, IEP chốt.
- Màn hình buổi học hiển thị điều khiển tương ứng loại chỉ số (✔/✘, +1, chọn mức hỗ trợ, đồng hồ).
- "Không có cơ hội quan sát" là giá trị hợp lệ, khác "0" (tránh dữ liệu sai — Hiến chương XI).
- Tiêu chí đạt chỉ là **gợi ý cho người duyệt**: hệ thống có thể báo "đã đủ dữ liệu theo tiêu chí", nhưng chuyển trạng
  thái mục tiêu "Đạt" do chuyên gia xác nhận (004).
- Hành vi thách thức (tần suất, cường độ) chỉ ghi nhận khi có kế hoạch hỗ trợ hành vi do chuyên gia lập; thư viện R1
  **không** cung cấp quy trình giảm hành vi (FBA/dập tắt) để tránh áp dụng sai.

---

## 7. Điều kiện áp dụng, giới hạn và rủi ro

| Rủi ro / giới hạn | Mô tả | Biện pháp đề xuất |
|---|---|---|
| Thay thế chuyên gia | Giáo viên/phụ huynh dùng thư viện như "chương trình can thiệp" không có đánh giá | Nhãn cố định: "Nội dung hỗ trợ chuyên môn, cần chuyên gia lựa chọn theo đánh giá của từng trẻ"; mục tiêu chỉ vào IEP qua chuyên gia (004) |
| Chẩn đoán ngầm | Dùng mốc/độ tuổi để gắn nhãn chậm phát triển | Không có trường "độ tuổi chuẩn"/"điểm chuẩn"; "mức phát triển tham khảo" chỉ để lọc; không hiển thị so sánh với trẻ điển hình (Hiến chương I; CG128 chỉ để xác định ranh giới) |
| Bằng chứng không đồng đều | Đa số nghiên cứu can thiệp sớm chất lượng thấp (Sandbank 2023; Cochrane 2018); "EBP" ≠ hiệu quả với mọi trẻ | Trường `evidence_level` + `limitations` bắt buộc; ưu tiên theo dõi dữ liệu của từng trẻ (007) để điều chỉnh |
| Tác dụng bất lợi | Theo dõi tác dụng bất lợi trong nghiên cứu còn thiếu (Sandbank 2023) | Trường `contraindications`; hướng dẫn dừng khi trẻ khó chịu; kênh báo sự việc (005, D-12) |
| Khác biệt văn hóa | Tài liệu gốc chủ yếu từ Anh/Mỹ: giao tiếp bằng mắt, kiểu chơi, kỳ vọng tự lập (ăn, ngủ riêng), vai trò ông bà, gia đình nhiều thế hệ | Chuyên gia VN biên soạn; mục tiêu tự phục vụ tôn trọng tập quán gia đình (ví dụ ăn bằng thìa/đũa, bát); tránh đặt "giao tiếp mắt" làm mục tiêu tự thân — ưu tiên giao tiếp có chức năng (quan điểm hiện đại, tôn trọng người tự kỷ — cần chuyên gia xác nhận) |
| Ngôn ngữ tiếng Việt | Thanh điệu, đại từ xưng hô theo quan hệ (con–mẹ, cháu–bà), phương ngữ Bắc/Trung/Nam; thuật ngữ chuyên ngành chưa thống nhất (prompt = gợi ý/nhắc/hỗ trợ) | Bảng thuật ngữ chuẩn do chuyên gia duyệt; mục tiêu ngôn ngữ chấp nhận biến thể phương ngữ và gần đúng âm; tôn trọng ngôn ngữ ở nhà (002 ghi "ngôn ngữ ở nhà", có thể là tiếng dân tộc) |
| Phương thức giao tiếp | Bắt buộc lời nói có thể loại trừ trẻ chưa có lời nói | Mục tiêu giao tiếp ghi "bằng phương thức bất kỳ (lời nói, cử chỉ, thẻ hình, thiết bị)" trừ khi chuyên gia chỉ định |
| Bản quyền | Biên soạn viên quen dùng VB-MAPP/ABLLS-R/ESDM có thể vô tình chép mục | Cam kết độc lập của tác giả; người kiểm định kiểm tra; không lưu bản sao công cụ trong hệ thống; hỏi luật sư về ranh giới "lấy cảm hứng" vs "tác phẩm phái sinh" |
| Giấy phép NC (WHO CST) và NICE ngoài Anh | Dễ hiểu nhầm "miễn phí = dùng được" | Chỉ trích dẫn; xin phép nếu muốn dùng nội dung; **không đưa vào kho dữ liệu AI** (NICE yêu cầu xin phép riêng cho AI) |
| AI dùng nội dung | AI (R4) dùng nội dung chưa duyệt | Chỉ trạng thái "Đã duyệt" được đưa vào retrieval (FR-024, Hiến chương IV) |
| An toàn vật lý | Hóc vật nhỏ, nước nóng, dị ứng thực phẩm, vận động té ngã | `safety_notes` bắt buộc; quy tắc: vật liệu nhỏ hơn ~3 cm phải có cảnh báo giám sát chặt với trẻ còn cho đồ vào miệng |
| Can thiệp chuyên sâu ngoài phạm vi | Vận động miệng/nuốt, cảm giác chuyên sâu, ăn uống chọn lọc (NICE CG170 2021 nhấn mạnh đánh giá và chuyển tuyến) | Đánh dấu "cần chuyên gia chuyên ngành"; thư viện R1 không cung cấp quy trình can thiệp các vấn đề này |

---

## 8. Nội dung mẫu (tự viết) — đã chuyển sang tệp đi kèm

> ⚠️ Mọi mục: **Draft — chưa kiểm định, không dùng cho trẻ thật.**

Bản 2 chuyển 7 mẫu của bản 1 (giữ nguyên nội dung, chuẩn hóa mã lĩnh vực và mức hỗ trợ) và bổ sung 8 mẫu mới vào
`docs/research/003-sample-content-draft.md`, dạng bảng 3 cột (Trường · Nội dung nháp · **Góp ý chuyên gia**) và ô
**Kết luận kiểm định** cho từng mục. Phủ đủ 9 lĩnh vực:

| Mã lĩnh vực (002) | Mục mẫu | Mới ở bản 2 |
|---|---|---|
| `COMMUNICATION` | S01 Yêu cầu đồ vật ưa thích · S02 Làm theo chỉ dẫn 1 bước | S02 |
| `SOCIAL_INTERACTION` | S03 Đáp lại khi được gọi tên · S04 Nhìn theo hướng chỉ | S04 |
| `PLAY_ENGAGEMENT` | S05 Luân phiên đơn giản · S06 Chơi giả vờ một bước | S06 |
| `SELF_CARE` | S07 Rửa tay theo bước · S08 Cởi và cất dép/giày | S08 |
| `MOTOR` | S09 Ném bóng mềm vào thùng 🔶 · S10 Bỏ vật vào hộp có lỗ/xâu hạt to 🔶 | S09, S10 |
| `LEARNING_SKILLS` | S11 Bắt chước hành động · S12 Ghép cặp ảnh | S12 |
| `EMOTION_REGULATION` | S13 Xin nghỉ bằng thẻ 🔶 | — |
| `ADAPTIVE` | S14 Chuyển tiếp theo lịch trình hình ảnh | — |
| `SENSORY` | S15 Yêu cầu điều chỉnh môi trường khi khó chịu với âm thanh 🔶 | S15 |

🔶 = bắt buộc người kiểm định chuyên ngành (OT cho vận động/cảm giác; chuyên gia hành vi cho S13). Thẻ EBP lấy từ
Hume 2021 (CC BY 4.0). Con số trong tiêu chí là minh họa (Q4).

---

## 9. Đề xuất quy trình kiểm định chuyên môn (D-09) và câu hỏi mở

### 9.1. Vai trò

| Vai trò | Ai (đề xuất D-09 phương án A) | Trách nhiệm |
|---|---|---|
| Tác giả | Chuyên gia các chi nhánh (đã được founder chỉ định) | Biên soạn từ nguồn công khai, tự viết; ký **cam kết biên soạn độc lập** (không sao chép VB-MAPP, ABLLS-R, ESDM Checklist, PEP-3, S-Edu, tài liệu NC của WHO…) |
| Người kiểm định | 1 người được chỉ định, **không phải tác giả** của mục đó | Kiểm tra theo checklist (9.2); quyết định Duyệt / Yêu cầu sửa / Từ chối, có lý do |
| Người kiểm định chuyên ngành (khi cần) | Nhà trị liệu ngôn ngữ, hoạt động, chuyên gia hành vi | Bắt buộc cho mục gắn cờ: hành vi thách thức, ăn uống, vận động miệng, cảm giác |
| Founder | — | Duyệt khung (taxonomy, thang bằng chứng, checklist), không duyệt từng mục |
| Luật sư (một lần, trước thương mại hóa) | Bên ngoài | Xác nhận chính sách nguồn và ranh giới bản quyền |

### 9.2. Checklist kiểm định mỗi mục (đề xuất)

1. Đúng cấu trúc: đủ trường bắt buộc; hành vi quan sát được; tiêu chí tương thích chỉ số.
2. Đúng chuyên môn: phù hợp trình tự phát triển; kỹ năng nền hợp lý; chiến lược hỗ trợ đúng thang D-18.
3. Bằng chứng: có ≥ 1 nguồn kiểm chứng được (URL/DOI); thẻ EBP đúng; mức bằng chứng đúng thang; giới hạn ghi rõ.
4. An toàn: lưu ý an toàn đầy đủ; không có kỹ thuật cấm (hình phạt, cách ly, ép buộc thể chất ngoài hỗ trợ nhẹ có hướng dẫn).
5. Tôn trọng trẻ: lấy điểm mạnh/sở thích làm trung tâm; không nhắm "xóa bỏ" hành vi vô hại; ngôn ngữ không kỳ thị.
6. Văn hóa – ngôn ngữ VN: thuật ngữ theo bảng chuẩn; ví dụ, vật liệu phù hợp gia đình VN; câu cho phụ huynh dễ hiểu.
7. Bản quyền: không trùng cấu trúc/văn bản của công cụ độc quyền; nguồn NC/hạn chế chỉ được trích dẫn.
8. Không chẩn đoán: không có ngôn ngữ chẩn đoán/tiên lượng.

### 9.3. Thang mức bằng chứng nội bộ (bản 1 — **đã thay bằng mục 11.10**)

| Mức | Ý nghĩa | Ví dụ nguồn |
|---|---|---|
| A | Thực hành có trong danh mục EBP (NCAEP 2020) **và**/hoặc được tổng quan hệ thống/phân tích gộp ủng hộ cho kết cục liên quan | Gợi ý, củng cố, hỗ trợ trực quan; NDBI (Sandbank 2023) |
| B | Có nghiên cứu bình duyệt hỗ trợ nhưng chưa đạt tiêu chí A, hoặc bằng chứng chất lượng thấp | Một số biến thể chương trình |
| C | Đồng thuận chuyên gia/thực hành tốt, chưa có nghiên cứu trực tiếp | Điều chỉnh văn hóa địa phương |
| D | Kinh nghiệm nội bộ trung tâm, chưa kiểm chứng | Chỉ cho thư viện riêng tổ chức; AI không dùng (đề xuất) |

### 9.4. Quy trình (khớp FR-024) — bản 2 dùng trạng thái `Draft` → `In review` → `Approved` → `Retired` (mục 11.11)

`Nháp` → (tác giả gửi) → `Chờ duyệt` → (kiểm định viên) → `Đã duyệt` (bất biến, phiên bản n) | `Yêu cầu sửa` → `Nháp`
→ … `Ngừng sử dụng` (khi có bằng chứng mới/phản hồi an toàn; IEP đang dùng được cảnh báo, không tự sửa) → `Lưu trữ`.
- Rà soát định kỳ 12–24 tháng hoặc khi nguồn cập nhật (ví dụ NICE dự kiến cập nhật phần can thiệp tâm lý xã hội CG170).
- Phản hồi thực địa: giáo viên báo "khó áp dụng/không an toàn" trên mục → hàng chờ của kiểm định viên.
- Thử nghiệm thực địa bộ khởi tạo với dữ liệu giả lập/role-play trước pilot (không dùng trẻ thật trước cổng G3).
- Audit đầy đủ (ai viết, ai duyệt, khi nào, lý do) — Hiến chương IX.

### 9.5. Câu hỏi cần founder / chuyên gia quyết

| # | Câu hỏi | Người quyết | Ảnh hưởng |
|---|---|---|---|
| Q1 | D-09: chỉ định tác giả, người kiểm định (tên, thời gian ~40–80 giờ), có cần kiểm định viên chuyên ngành (ngôn ngữ, hoạt động, hành vi) không? | Founder | Tiến độ R1 |
| Q2 | Duyệt taxonomy nhóm → kỹ năng và định dạng mã (mục 3, 11.1). Mã 9 lĩnh vực **đã chốt** ở 002 data-model; 003 bỏ bảng SkillDomain riêng — đồng ý? | Founder + chuyên gia | Contract chung 002–003 |
| Q3 | Thang mức bằng chứng A–D (11.10) có dùng không? Nội dung mức D có cho AI dùng ở R4? | Founder + chuyên gia | Hiến chương IV, 010 |
| Q4 | Tiêu chí đạt mặc định (ví dụ 80% × 3 buổi, ≥ 5 cơ hội/buổi, duy trì sau 2–4 tuần) — giá trị chuẩn của trung tâm là gì? | Chuyên gia | 004, 007 |
| Q5 | Thuật ngữ tiếng Việt chuẩn: prompt (gợi ý/nhắc/hỗ trợ), 5 mức D-18, tên 28 EBP | Chuyên gia | UX, báo cáo |
| Q6 | R1 có đưa mục tiêu liên quan hành vi thách thức/FCT không, hay chỉ mục tiêu kỹ năng tích cực? | Founder + chuyên gia hành vi | An toàn chuyên môn |
| Q7 | Lĩnh vực Cảm giác và Vận động miệng/ăn uống: chỉ "điều chỉnh môi trường + chuyển tuyến" hay có mục tiêu can thiệp? | Chuyên gia (OT/SLP) | Phạm vi nội dung |
| Q8 | Có muốn xin phép WHO dùng tài liệu CST (giấy phép NC) hoặc mua giấy phép quốc tế NICE không, hay chỉ trích dẫn? | Founder (+ luật sư) | Pháp lý, chi phí |
| Q9 | Cần luật sư xác nhận: (a) ranh giới ý tưởng vs hình thức thể hiện theo Luật SHTT VN; (b) dùng tên thực hành/nhãn hiệu (PECS®, TEACCH®, ASI®) trong thẻ; (c) điều khoản trách nhiệm khi trung tâm tự tải nội dung vào thư viện riêng | Luật sư | Rủi ro bản quyền |
| Q10 | Có cho phép ghi "trẻ đang dùng PECS/chương trình X" như dữ liệu hồ sơ (do chuyên gia nhập) không? | Founder | 002/004 |
| Q11 | Thư viện chung toàn hệ thống do ai sở hữu và bảo trì sau khi bán cho trung tâm độc lập (nội dung do chuyên gia chuỗi 7 chi nhánh viết)? Quyền tác giả/hợp đồng với tác giả? | Founder + luật sư | Thương mại (R5) |
| Q12 | Có hợp tác thẩm định với cơ sở đào tạo giáo dục đặc biệt tại VN (ví dụ khoa giáo dục đặc biệt của trường sư phạm) để kiểm chứng độc lập (Hiến chương: kiểm chứng với trung tâm độc lập)? | Founder | Chất lượng, uy tín |
| Q13 | Cho phép mở các host `www.who.int`, `ncaep.fpg.unc.edu`, `afirm.fpg.unc.edu`, `www.cdc.gov`, `pmc.ncbi.nlm.nih.gov`, `link.springer.com`, `vbpl.vn` để chụp trang giấy phép và đọc toàn văn (vẫn bị chặn khi thử lại 2026-12-03)? | Founder | Độ tin cậy mục 1.1 (các dòng [XM-1P]/[CXM]) |
| Q14 | Chấp nhận Hume 2021 (CC BY 4.0) làm nguồn chính cho danh mục thẻ EBP, và CDC LTSAE (public domain) làm tài liệu tham khảo kỹ năng nền? | Founder + luật sư | Mục 1.1, 1.3 |
| Q15 | Dùng bộ ký hiệu Mulberry (CC BY-SA) cho thẻ hình mẫu, hay tự vẽ/ảnh thật? (Điều kiện share-alike cần luật sư xem) | Founder + luật sư | AAC, vật liệu hoạt động |
| Q16 | Chốt 4 trạng thái `Draft`/`In review`/`Approved`/`Retired` (11.11) và quy tắc "mỗi mã một bản Approved hiện hành" (11.12)? | Founder | Spec 003, 004 |
| Q17 | Xác nhận quy tắc AI: không dùng chẩn đoán làm khóa truy xuất/xếp hạng (11.13, 12.1); mức D không vào chỉ mục | Founder + chuyên gia | Hiến chương I, IV; 010 |
| Q18 | D-09: ai kiểm định bộ 15 mục mẫu (có OT cho S09, S10, S15; chuyên gia hành vi cho S13) và hạn góp ý? | Founder | Thử quy trình kiểm định |

---

## 10. Định hướng: thư viện riêng, biên soạn độc lập (yêu cầu founder B)

1. **Thư viện riêng của sản phẩm**, do chuyên gia chi nhánh biên soạn độc lập (D-09 phương án A), dựa trên **nguyên lý
   khoa học** đã công bố (mục 1.1 dòng 6, 27) và kinh nghiệm thực hành tại VN; người kiểm định chuyên môn duyệt trước khi
   dùng (mục 11.11).
2. **Không sao chép** S-Edu, Luca, ABLLS-R, VB-MAPP, ESDM Curriculum Checklist, PEP-3, PECS, TEACCH hay chương trình
   thương mại nào — kể cả khi có thể xin phép. "Không sao chép" gồm: văn bản, danh mục mục/mốc, thứ tự, mã, cấp độ, cấu
   trúc lĩnh vực × cấp, biểu mẫu, tiêu chí chấm, hình minh họa.
3. **Được dùng:** khái niệm và nguyên lý (củng cố, gợi ý, phân tích nhiệm vụ, NDBI, AAC…), tên thực hành chung, dữ kiện
   và kết luận nghiên cứu (có trích dẫn), tài liệu `PD`/`OPEN-COM` theo điều kiện giấy phép.
4. **Bảo đảm độc lập:** (a) tác giả ký cam kết biên soạn độc lập; (b) không để bản sao công cụ thương mại trong hệ thống
   hay thư mục làm việc chung khi biên soạn; (c) mỗi mục ghi nguồn; (d) người kiểm định kiểm điểm 7 checklist (bản
   quyền); (e) tác giả quen công cụ X không viết lại kỹ năng "theo trí nhớ" của X — viết từ trình tự phát triển chung
   và quan sát thực tế.
5. **Kiểm định chuyên gia là điều kiện bắt buộc** để nội dung được dùng cho trẻ thật và được AI truy xuất.

## 11. Đặc tả 13 nội dung của thư viện (yêu cầu founder C)

### 11.1. Taxonomy lĩnh vực phát triển

- Dùng **đúng 9 mã đã chốt** ở `specs/002-student-profile/data-model.md` (bảng `development_domains`, contract 002↔003,
  lớp `global`, `status active|retired`, mã không tái sử dụng): `COMMUNICATION`, `SOCIAL_INTERACTION`,
  `PLAY_ENGAGEMENT`, `SELF_CARE`, `MOTOR`, `LEARNING_SKILLS`, `EMOTION_REGULATION`, `ADAPTIVE`, `SENSORY`.
- 003 **không tạo bảng lĩnh vực thứ hai**: `SkillDomain` của bản 1 bỏ; `SkillGroup` tham chiếu trực tiếp
  `development_domains.code`. Tiền tố mã nhóm 3 chữ (`COM`, `SOC`, `PLY`, `SLF`, `MOT`, `LRN`, `EMO`, `ADP`, `SEN`) chỉ là
  tiền tố hiển thị, ánh xạ cố định 1–1 với 9 mã trên (bảng 3.3).
- Cấp bậc: `development_domains` (002) → `SkillGroup` → `Skill` → `GoalTemplate` → `Activity` (n–n với Goal) →
  `MeasurementCriterion`. Mỗi Skill có 1 lĩnh vực chính + 0..n lĩnh vực phụ.

### 11.2. Cấu trúc kỹ năng và kỹ năng nền (prerequisite graph)

- **Đồ thị có hướng không chu trình (DAG)**: cạnh `A → B` nghĩa là "A là kỹ năng nền của B". Hệ thống từ chối lưu cạnh
  tạo chu trình (kiểm tra khi gửi duyệt).
- **Loại cạnh:** `REQUIRED` (thường cần trước khi dạy B) và `SUPPORTIVE` (giúp học B dễ hơn, không bắt buộc). Chuyên gia
  có thể bỏ qua cạnh `REQUIRED` cho từng trẻ (có lý do) — kỹ năng nền là **gợi ý sư phạm, không phải cổng chặn**.
- **Không dùng độ tuổi** làm cạnh hay điều kiện; mốc CDC (mục 1.1 dòng 19) chỉ là tham khảo cho tác giả.
- Cạnh thuộc **phiên bản** của Skill đích (thay đổi cạnh = phiên bản mới, mục 11.12).
- Dùng cho: tìm theo kỹ năng nền (FR-025); gợi ý "kỹ năng tiếp theo" khi trẻ đã đạt các kỹ năng nền (004/010); cảnh báo
  khi IEP chọn mục tiêu mà kỹ năng nền chưa được ghi nhận.
- Ví dụ đồ thị cho 15 mục mẫu (R = REQUIRED, S = SUPPORTIVE):

```
SOC.RSP.002 (chú ý tới người lớn) ─R→ SOC.RSP.001 (S03) ─R→ SOC.JA.001 (S04) ─S→ COM.REC.001 (S02)
SOC.RSP.001 (S03) ─R→ COM.REC.001 (S02) ─S→ SLF.HYG.001 (S07)
                                          └─S→ ADP.TRN.001 (S14)
PLY.EXP.001 (ưa thích đồ vật) ─R→ COM.REQ.001 (S01) ─R→ EMO.HLP.001 (S13)
                                                  └─R→ SEN.SLF.001 (S15)
MOT.FIN.001 (S10) ─S→ LRN.IMI.001 (S11) ─R→ PLY.SYM.001 (S06)
                                       └─S→ LRN.MTC.001 (S12) ─S→ ADP.TRN.001 (S14)
PLY.EXP.002 (chơi chức năng) ─R→ PLY.SOC.001 (S05) ;  EMO.TOL.001 (chờ ngắn) ─S→ PLY.SOC.001 (S05)
MOT.GRS.002 (đứng vững) ─R→ MOT.GRS.001 (S09) ;  MOT.GRS.002 ─S→ SLF.DRS.001 (S08), SLF.HYG.001 (S07)
```

### 11.3. Mục tiêu (GoalTemplate)

Giữ cấu trúc mục 4 (ABCD/SMART, 14 trường FR-021). Bổ sung: `support_level_target` dùng mã D-18 (11.6);
`applicability` theo 11.7; `adaptations` theo 11.8; `safety_notes` theo 11.9; `evidence` theo 11.10. Mục tiêu trong
thư viện là **mẫu có tham số**; giá trị cụ thể, thời hạn, người phụ trách đặt ở IEP (004).

### 11.4. Hoạt động (Activity)

Giữ cấu trúc mục 5 (FR-022). Một hoạt động phục vụ nhiều mục tiêu; hoạt động có phiên bản riêng. Bắt buộc có: các bước
đánh số, vật liệu sẵn có tại VN, bối cảnh (`CENTER_1_1`, `CENTER_GROUP`, `HOME`), câu cho phụ huynh nếu có `HOME`.

### 11.5. Tiêu chí đo

Giữ 9 loại chỉ số mục 6.1. Quy tắc: mỗi mục tiêu **một chỉ số chính** + tối đa một chỉ số phụ (thường `PROMPT_LEVEL`);
tiêu chí đạt gồm ngưỡng + số buổi + số người/bối cảnh; "Không có cơ hội" ≠ 0; đạt tiêu chí chỉ là đề xuất, chuyên gia xác
nhận (004). Giá trị mặc định chờ chuyên gia chốt (Q4).

### 11.6. Mức hỗ trợ (D-18 — chưa duyệt)

| Thứ tự | Mã đề xuất | Tên tiếng Việt (chờ chuyên gia thống nhất) | Mô tả ngắn |
|---|---|---|---|
| 0 | `INDEPENDENT` | Độc lập | Trẻ thực hiện khi có tình huống/chỉ dẫn tự nhiên, không thêm gợi ý |
| 1 | `VERBAL` | Gợi ý lời nói | Thêm lời nhắc ngoài chỉ dẫn ban đầu |
| 2 | `GESTURE_VISUAL` | Gợi ý cử chỉ/hình ảnh | Chỉ, gật, thẻ hình, bảng bước |
| 3 | `MODEL` | Làm mẫu | Người lớn làm toàn bộ hành động để trẻ làm theo |
| 4 | `PHYSICAL` | Hỗ trợ thể chất | Hướng dẫn bằng tay, **nhẹ**, dừng khi trẻ chống cự; không ép |

- Cấu hình được theo tổ chức (đổi tên hiển thị, ẩn mức) nhưng **mã và thứ tự cố định** để so sánh dữ liệu và cho AI.
- Giá trị ghi nhận khác (không phải mức hỗ trợ): `NO_OPPORTUNITY`, `NOT_ATTEMPTED`, `REFUSED` — không tính vào %.
- Hướng giảm gợi ý (ít → nhiều, hoặc nhiều → ít) là lựa chọn sư phạm của chuyên gia, ghi ở IEP, không cố định trong thư viện.
- Một số trẻ dùng AAC: "Độc lập" nghĩa là độc lập **bằng phương thức của trẻ**.

### 11.7. Điều kiện áp dụng

Trường có cấu trúc (để lọc) + văn bản: `requires_skills[]` (liên kết 11.2), `communication_modalities[]` (lời nói, cử
chỉ, thẻ hình, thiết bị — phương thức tối thiểu cần có), `settings[]`, `support_need_tags[]` (phù hợp/không phù hợp),
`not_applicable_when` (văn bản: mệt, ốm, quá tải; điều kiện y khoa cần ý kiến chuyên môn), `specialist_required`
(`NONE` · `OT` · `SLP` · `BEHAVIOR`). **Không có trường chẩn đoán, không có trường độ tuổi chuẩn.**

### 11.8. Cách điều chỉnh hoạt động

Năm trục điều chỉnh, mỗi hoạt động điền ít nhất 3 trục đầu: (1) **độ khó** — dễ hơn/khó hơn (số lựa chọn, khoảng cách,
số bước, thời lượng); (2) **mức hỗ trợ** — theo 11.6; (3) **sở thích** — theo nhóm sở thích 002 (đồ vật, hoạt động, nhân
vật/chủ đề, giác quan); (4) **nhu cầu hỗ trợ** — phương thức giao tiếp, nhạy cảm âm thanh/chạm, cần vận động, thời gian
chú ý; (5) **bối cảnh** — trung tâm 1-1, nhóm, gia đình (vật liệu thay thế sẵn có ở nhà VN). Giáo viên chỉ chọn điều
chỉnh có sẵn; điều chỉnh mới → phản hồi về kiểm định viên.

### 11.9. Lưu ý an toàn

Danh mục an toàn chuẩn (chọn + ghi chi tiết): `CHOKING` (vật < ~3 cm), `WATER_TEMP`, `SHARP`, `FALL` (bục, vận động),
`FOOD_ALLERGY`, `NOISE`, `PHYSICAL_GUIDANCE` (chỉ nhẹ, dừng khi chống cự), `ELOPEMENT` (ra khỏi phòng/cửa), `PRIVACY`
(ảnh/video trẻ cần đồng ý — 002), `MEDICAL_CLEARANCE` (cần ý kiến bác sĩ/OT). **Cấm** trong mọi nội dung: hình phạt,
cách ly/khóa phòng, ép buộc thể chất, rút bỏ nhu cầu cơ bản (ăn, uống, đi vệ sinh) làm hệ quả. Mục có cờ `PHYSICAL`
hoặc vận động/cảm giác → bắt buộc người kiểm định chuyên ngành.

### 11.10. Nguồn bằng chứng (thang bằng chứng — thay mục 9.3)

| Mức | Ý nghĩa | Được AI truy xuất? |
|---|---|---|
| A | Thực hành có trong danh mục EBP (Hume 2021) **và** phù hợp kết cục/độ tuổi theo ma trận của nghiên cứu, hoặc được tổng quan hệ thống ủng hộ | Có (nếu `Approved`) |
| B | Có nghiên cứu bình duyệt hỗ trợ nhưng chưa đạt A, hoặc A nhưng kết cục/độ tuổi nằm ngoài ma trận | Có, kèm nhãn "bằng chứng hạn chế" |
| C | Đồng thuận chuyên gia/thực hành tốt; điều chỉnh văn hóa địa phương | Có, kèm nhãn "dựa trên đồng thuận chuyên gia" |
| D | Kinh nghiệm nội bộ chưa kiểm chứng | Chỉ thư viện riêng tổ chức; **AI không truy xuất** (đề xuất — Q3) |

Mỗi nguồn trong trường `sources[]` lưu: loại (bài báo, hướng dẫn, văn bản pháp quy, khái niệm), trích dẫn đầy đủ,
URL/DOI, **nhóm giấy phép** (mục 1.1), ngày kiểm. Nguồn `OPEN-NC`/`PERMISSION`/`UNVERIFIED` chỉ được trích dẫn, không
chép văn bản.

### 11.11. Quy trình chuyên gia kiểm định (D-09)

Trạng thái theo yêu cầu founder: **`Draft` → `In review` → `Approved` → `Retired`**.

| Chuyển | Ai | Điều kiện |
|---|---|---|
| (mới) → `Draft` | Tác giả (chuyên gia chi nhánh) | Tạo mới, hoặc tạo phiên bản n+1 từ bản `Approved` |
| `Draft` → `In review` | Tác giả | Kiểm tra tự động đạt (mục 4.4; DAG không chu trình; đủ nguồn + nhóm giấy phép) |
| `In review` → `Approved` | Kiểm định viên **khác tác giả**; + kiểm định viên chuyên ngành nếu có cờ | Checklist 8 điểm (9.2) đạt; ghi kết luận + lý do |
| `In review` → `Draft` | Kiểm định viên | Yêu cầu sửa (bắt buộc ghi góp ý) |
| `Approved` → `Retired` | Kiểm định viên hoặc người phụ trách thư viện | Có bằng chứng mới, phản hồi an toàn, hoặc đã có phiên bản thay thế; ghi lý do |

- Từ chối hẳn = `Draft` bị lưu trữ (không xóa). `Retired` không quay lại `Approved`; muốn dùng lại → phiên bản mới.
- Bản 1 dùng "Nháp/Chờ duyệt/Đã duyệt/Ngừng/Lưu trữ": ánh xạ `Draft`/`In review`/`Approved`/`Retired`; "Lưu trữ" là
  cờ ẩn khỏi danh sách, không phải trạng thái riêng.
- Audit đầy đủ (ai, khi nào, lý do); phản hồi thực địa của giáo viên tạo việc trong hàng chờ kiểm định viên.
- Bộ mẫu `003-sample-content-draft.md` là đầu vào thử quy trình: chuyên gia góp ý → tác giả sửa → kiểm định viên duyệt.

### 11.12. Versioning

- Khóa nội dung = `code` (ổn định, không tái sử dụng) + `version` (số nguyên tăng). Bản `Approved` **bất biến**: mọi
  thay đổi, kể cả sửa chính tả, tạo phiên bản mới ở `Draft` (Hiến chương IX). Có thể đánh dấu thay đổi `minor` (diễn
  đạt) / `major` (hành vi, tiêu chí, an toàn) để quyết định có cảnh báo IEP hay không.
- **IEP tham chiếu phiên bản**: mục tiêu IEP lưu `(goal_template_code, version)` + bản chụp các giá trị đã điền; IEP không
  tự đổi khi thư viện ra phiên bản mới. Khi phiên bản bị `Retired` hoặc có `major` mới → IEP đang dùng hiện cảnh báo cho
  chuyên gia, chuyên gia quyết định chuyển hay giữ.
- Tại một thời điểm, mỗi `code` có tối đa **một** phiên bản `Approved` hiện hành; bản cũ tự chuyển `Retired` (lý do
  "superseded") khi bản mới được duyệt.
- Cạnh kỹ năng nền, liên kết Goal–Activity, nguồn thuộc phiên bản. Thư viện riêng tổ chức sao chép từ thư viện chung →
  mã mới tiền tố `ORG-…` + trường `derived_from (code, version)`.

### 11.13. Cách AI truy xuất nội dung đã duyệt (R4, FR-024, Hiến chương IV)

1. **Chỉ `Approved`**: chỉ phiên bản `Approved` hiện hành (hoặc đúng phiên bản IEP đang tham chiếu khi giải thích IEP)
   được đưa vào chỉ mục truy xuất. `Draft`, `In review`, `Retired`, mức bằng chứng D: **không** đưa vào chỉ mục —
   lọc ở tầng dữ liệu, không chỉ ở prompt.
2. **Phạm vi tenant**: thư viện chung + thư viện riêng của chính tổ chức (qua tenant context + RLS); không bao giờ lấy
   thư viện riêng của tổ chức khác.
3. **Lọc theo hồ sơ, không theo chẩn đoán**: đầu vào lọc/xếp hạng là kỹ năng đã đánh giá, kỹ năng nền đã đạt, mức hỗ trợ
   hiện tại, phương thức giao tiếp, sở thích, nhu cầu hỗ trợ, bối cảnh, dữ liệu quan sát gần đây (mục 12). Trường chẩn
   đoán **không** là khóa truy xuất hay đặc trưng xếp hạng; AI không được suy diễn "chẩn đoán X → nội dung Y".
4. **Trích nguồn bắt buộc**: mỗi gợi ý hiển thị `code` + `version` + tên mục + nguồn khoa học + mức bằng chứng; gợi ý
   không trỏ tới mục thư viện cụ thể thì không hiển thị.
5. **Không có nội dung phù hợp** → AI trả "chưa có nội dung đã duyệt phù hợp", không tự viết hoạt động mới cho trẻ.
6. AI **không** ghi vào thư viện ở R1–R4; nếu sau này cho phép AI soạn nháp, bản nháp mang nhãn `N6_AI_SUGGESTED`, vào
   `Draft`, và đi đúng quy trình 11.11.
7. Gợi ý AI là đề xuất cho chuyên gia (nhãn nguồn `N6_AI_SUGGESTED` ở 002), không tự vào IEP. Lưu nhật ký: tập ứng viên,
   bộ lọc, phiên bản, ai chấp nhận/từ chối.

## 12. Cách dùng thư viện theo hồ sơ cá nhân (yêu cầu founder D)

### 12.1. Nguyên tắc

1. **Không có quy tắc cứng "chẩn đoán → giáo án cố định".** Thư viện không có trường chẩn đoán; không có "gói cho trẻ
   tự kỷ", "gói ADHD".
2. **Bắt đầu từ trẻ cụ thể:** hồ sơ (002), đánh giá kỹ năng (004, theo mức hỗ trợ D-18), điểm mạnh, sở thích, nhu cầu
   hỗ trợ, phương thức giao tiếp, dữ liệu quan sát buổi học (005/007), ưu tiên của gia đình.
3. **Ba bước:** (a) chọn **kỹ năng ưu tiên** (chuyên gia, cùng gia đình) — AI chỉ gợi ý từ kỹ năng mà kỹ năng nền đã
   đạt hoặc gần đạt; (b) chọn **mục tiêu mẫu** phù hợp mức hỗ trợ hiện tại; (c) chọn **hoạt động + điều chỉnh** theo sở
   thích, nhu cầu hỗ trợ, bối cảnh.
4. **Chẩn đoán/nhận định chuyên môn là bối cảnh cho chuyên gia đọc**, không phải bộ lọc. Hai trẻ cùng chẩn đoán có thể
   nhận gợi ý hoàn toàn khác; hai trẻ khác chẩn đoán có thể dùng cùng một mục tiêu.
5. **Điều chỉnh theo dữ liệu:** 2–3 buổi không tiến bộ → xem lại mức hỗ trợ, hoạt động, kỹ năng nền (007), không đổi
   "gói".
6. Mục cần chuyên ngành (🔶) chỉ được gợi ý khi hồ sơ có chuyên gia tương ứng phụ trách hoặc đã có khuyến nghị chuyên môn.

### 12.2. Dữ liệu hồ sơ → ảnh hưởng tới gợi ý

| Dữ liệu (nguồn) | Ảnh hưởng | Không được làm |
|---|---|---|
| Kỹ năng đã đánh giá + mức hỗ trợ (004) | Chọn kỹ năng kế tiếp theo đồ thị 11.2; chọn `support_level_target` thấp hơn mức hiện tại một bậc | Suy ra "cấp độ" của trẻ hay so với tuổi |
| Phương thức giao tiếp (002) | Lọc mục tiêu/hoạt động chấp nhận phương thức đó | Bắt buộc lời nói khi trẻ dùng AAC |
| Sở thích (002 FR-039) | Chọn biến thể `interest_adaptation`, vật liệu | — |
| Điểm mạnh (002) | Ưu tiên hoạt động tận dụng điểm mạnh (ví dụ trí nhớ hình ảnh → hỗ trợ trực quan) | — |
| Nhu cầu hỗ trợ (002, `SENSORY`…) | Loại hoạt động có `support_need_tags` không phù hợp; thêm điều chỉnh môi trường | Coi nhu cầu hỗ trợ là "vấn đề cần xóa" |
| Dữ liệu quan sát (005/007) | Đề xuất giảm/tăng độ khó, đổi hoạt động | Kết luận lâm sàng |
| Chẩn đoán/nhận định chuyên môn (002 N1) | Chỉ hiển thị cho chuyên gia làm bối cảnh | Dùng làm bộ lọc hoặc đặc trưng xếp hạng |

### 12.3. Ví dụ kết hợp (trẻ giả lập, không phải trẻ thật)

| Nhóm hồ sơ thường gặp | Ví dụ trẻ giả lập | Cách kết hợp (không theo chẩn đoán) |
|---|---|---|
| Tự kỷ | "Bé A" 4 tuổi: chưa có lời nói, thích ô tô, đáp ứng gọi tên tốt, chưa nhìn theo hướng chỉ, nhạy cảm tiếng ồn | Kỹ năng ưu tiên S04 (nền S03 đã đạt) rồi S01 qua thẻ hình; biến thể sở thích ô tô; thêm S15 vì nhu cầu hỗ trợ âm thanh (OT xem). **Không** gợi ý S02 bằng lời khi chưa có S04 |
| Tự kỷ (khác) | "Bé B" 6 tuổi: nói câu ngắn, ghép cặp tốt, khó chuyển hoạt động | S14 lịch trình hình ảnh (điểm mạnh thị giác), S06 chơi giả vờ — khác hẳn Bé A dù cùng chẩn đoán |
| ADHD | "Bé C" 7 tuổi: nói tốt, khó chờ lượt, thích vận động | S05 với biến thể vận động (lăn bóng xa hơn, nhiều lượt nhanh), S09 làm hoạt động xen kẽ; chỉ số `DURATION`/`FREQUENCY`; buổi ngắn |
| Chậm nói | "Bé D" 3 tuổi: hiểu tốt, nói ít từ, chơi giả vờ tốt | S01 mức khó hơn (2 từ), S02 với chỉ dẫn mới; không cần S04/S06 vì đã đạt — dữ liệu đánh giá quyết định |
| Khó khăn giao tiếp | "Bé E" 5 tuổi: dùng thiết bị AAC, ít khởi xướng | S01 qua thiết bị, S13 xin nghỉ qua thiết bị (chuyên gia chọn); "Độc lập" tính bằng thiết bị |
| Chậm phát triển | "Bé F" 4 tuổi: vận động tinh còn yếu, rất hợp tác, thích âm nhạc | S10 (OT), S11 qua bài hát, S08 tự phục vụ; chọn hoạt động có nhịp/bài hát |
| Nhu cầu hỗ trợ giáo dục khác | "Bé G" 8 tuổi: học hòa nhập, đọc chậm, lo âu khi đổi lịch | S14 cho chuyển tiếp; mục `LRN.ACA` (chưa có mẫu) do chuyên gia chọn; thông tin trường học theo TT 03/2018 |

Các ví dụ chỉ minh họa logic kết hợp; quyết định cuối cùng là của chuyên gia phụ trách và gia đình.
---

## 13. Tài liệu tham khảo (URL, năm)

1. WHO (2022). *Caregiver skills training for families of children with developmental delays or disabilities* (bộ 5
   phần). Licence: CC BY-NC-SA 3.0 IGO. https://www.who.int/publications/i/item/9789240048836 ;
   https://www.who.int/teams/mental-health-and-substance-use/treatment-care/who-caregivers-skills-training-for-families-of-children-with-developmental-delays-and-disorders ;
   khóa OpenWHO: https://openwho.org/courses/caregiver-skills-training
2. Hamdani S.U. et al. (2021). Cluster RCT chương trình huấn luyện kỹ năng phụ huynh tại Pakistan. Int J Ment Health Syst.
   https://pubmed.ncbi.nlm.nih.gov/34059074/ ; thử nghiệm NCT04255472: https://clinicaltrials.gov/study/NCT04255472
3. NICE (2013, cập nhật 2021). CG170 *Autism spectrum disorder in under 19s: support and management*.
   https://www.nice.org.uk/guidance/cg170
4. NICE (2011, cập nhật 2017). CG128 *Autism spectrum disorder in under 19s: recognition, referral and diagnosis*.
   https://www.nice.org.uk/guidance/cg128
5. NICE — Reusing our content (quốc tế; AI). https://www.nice.org.uk/reusing-our-content/use-of-our-content-internationally ;
   https://www.nice.org.uk/reusing-our-content/use-of-our-content-for-ai-purposes
6. Steinbrenner J.R., Hume K., Odom S.L. et al. (2020). *Evidence-Based Practices for Children, Youth, and Young Adults
   with Autism*. FPG/NCAEP. https://ncaep.fpg.unc.edu/wp-content/uploads/EBP-Report-2020.pdf
7. Hume K. et al. (2021). Evidence-Based Practices for Children, Youth, and Young Adults with Autism: Third Generation
   Review. J Autism Dev Disord. https://doi.org/10.1007/s10803-020-04844-2 (PMC8510990)
8. AFIRM — Autism Focused Intervention Resources & Modules, FPG–UNC. https://afirm.fpg.unc.edu/ (điều khoản: chưa xác minh)
9. Schreibman L. et al. (2015). Naturalistic Developmental Behavioral Interventions. J Autism Dev Disord 45(8):2411–2428.
   https://doi.org/10.1007/s10803-015-2407-8
10. Sandbank M. et al. (2023). Autism intervention meta-analysis of early childhood studies (Project AIM). BMJ 383:e076733.
    https://pubmed.ncbi.nlm.nih.gov/37963634/
11. Reichow B. et al. (2018). Early intensive behavioral intervention (EIBI) for young children with ASD. Cochrane
    CD009260.pub3. https://pubmed.ncbi.nlm.nih.gov/29742275/
12. Dawson G. et al. (2010). RCT of an intervention for toddlers with autism: the Early Start Denver Model. Pediatrics.
    https://pubmed.ncbi.nlm.nih.gov/19948568/
13. Rogers S.J. et al. (2019). Multisite RCT of ESDM. J Am Acad Child Adolesc Psychiatry 58(9):853–865.
    https://doi.org/10.1016/j.jaac.2019.01.004
14. Guilford Press — *ESDM Curriculum Checklist for Infants and Young Autistic Children*, 2nd ed. (Rogers & Dawson).
    https://www.guilford.com/books/Early-Start-Denver-Model-Curriculum-Checklist-Infants-Young/Rogers-Dawson/9781462559206
15. UNC TEACCH — Certification Program. https://teacch.com/trainings/teacch-professional-certification-program
16. Pyramid Educational Consultants — PECS. https://pecsusa.com/ (nhãn hiệu; chi tiết đăng ký: chưa xác minh)
17. Ganz J.B. et al. (2012). Meta-analysis of aided AAC for individuals with autism. J Autism Dev Disord 42(1):60–74.
    https://doi.org/10.1007/s10803-011-1212-2
18. Sundberg M.L. (2008). *VB-MAPP Guide*. AVB Press (ấn bản 2: 2014). Mô tả: https://en.wikipedia.org/wiki/Verbal_Behavior_Milestones_Assessment_and_Placement_Program (nguồn thứ cấp)
19. Partington J.W. (2006). *ABLLS-R*. Behavior Analysts, Inc. Review Buros:
    https://marketplace.unl.edu/buros/test-reviews/categories/developmental/assessment-of-basic-language-and-learning-skills-revised-the.html
20. Schopler E. et al. (2005). *PEP-3*. PRO-ED. https://proedinc.com/products-11985.html
21. Zubler J.M. et al. (2022). Evidence-Informed Milestones for Developmental Surveillance Tools. Pediatrics.
    https://pubmed.ncbi.nlm.nih.gov/35132439/ ; CDC: https://www.cdc.gov/act-early/milestones/key-points.html
22. Bộ GD&ĐT (2018). Thông tư 03/2018/TT-BGDĐT quy định về giáo dục hòa nhập đối với người khuyết tật.
    https://luatvietnam.vn/giao-duc/thong-tu-03-2018-tt-bgddt-quy-dinh-ve-giao-duc-hoa-nhap-doi-voi-nguoi-khuyet-tat-160422-d1.html
    (cần đối chiếu bản chính thức tại vbpl.moj.gov.vn và văn bản sửa đổi 10/2025/TT-BGDĐT)

**Bổ sung bản 2 (kiểm giấy phép 2026-12-03, qua trích đoạn tìm kiếm — trang gốc bị chặn):**

23. Hume K. et al. — giấy phép CC BY 4.0: https://link.springer.com/article/10.1007/s10803-020-04844-2 ; đính chính
    2022: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11972181/
24. WHO–UNICEF (2023). *Global report on children with developmental disabilities: from the margins to the mainstream*.
    CC BY-NC-SA 3.0 IGO. https://www.who.int/publications/i/item/9789240080232
25. NICE — Use of our content internationally: https://www.nice.org.uk/reusing-our-content/use-of-our-content-internationally
26. Sandbank et al. (2023) — CC BY-NC 4.0: PMC (đính chính) https://pmc.ncbi.nlm.nih.gov/articles/PMC13159617/ ; OSF
    Project AIM https://osf.io/kr2cd/
27. Guilford Press — Permissions: https://www.guilford.com/permissions
28. CDC — Use of Agency Materials: https://www.cdc.gov/other/agencymaterials.html ; LTSAE customization:
    https://www.cdc.gov/act-early/resources/customization.html ; CDC Stacks (nhãn Public Domain):
    https://stacks.cdc.gov/view/cdc/47458
29. UNICEF — Publications FAQ: https://www.unicef.org/india/frequently-asked-questions-publications ;
    https://www.unicef.org/legal
30. ARASAAC — Terms of use: https://aulaabierta.arasaac.org/en/terms-of-use
31. Mulberry Symbols — https://www.opensymbols.org/repositories/mulberry ; Global Symbols terms:
    https://globalsymbols.com/about/terms-and-conditions
32. Luật Sở hữu trí tuệ, Điều 15 (đối tượng không thuộc phạm vi bảo hộ quyền tác giả):
    https://thuvienphapluat.vn/hoi-dap-phap-luat/cac-doi-tuong-khong-thuoc-pham-vi-bao-ho-quyen-tac-gia-235097.html ;
    văn bản hợp nhất 2025: https://datafiles.chinhphu.vn/cpp/files/vbpq/2025/9/155-vbhn-vpqh.pdf (chưa đọc)
33. Bộ GD&ĐT — Thông tư 51/2020/TT-BGDĐT sửa đổi Chương trình Giáo dục mầm non:
    https://vbpl.vn/TW/Lists/vbpq/Attachments/147474/51-2020-TT-BGDĐT.doc ; Thông tư 03/2018 Điều 14:
    https://pbgdpl.moj.gov.vn/qt/tintuc/Lists/ToGap/Attachments/367/Tờ%2020.pdf
34. UNESCO — CC BY-SA 3.0 IGO: https://creativecommons.org/licenses/by/3.0/igo/ (giấy phép từng tài liệu phải kiểm riêng)
35. Schreibman et al. (2015) — bản eScholarship ghi "published with open access at Springerlink.com" (chưa thấy tên
    giấy phép): https://escholarship.org/content/qt05n894kb/qt05n894kb.pdf
