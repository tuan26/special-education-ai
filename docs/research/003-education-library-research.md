# Nghiên cứu nền cho Feature 003 — Thư viện giáo dục (mục tiêu kỹ năng, hoạt động, tiêu chí đo)

| Thuộc tính | Giá trị |
|---|---|
| Loại tài liệu | Nghiên cứu đầu vào cho `/speckit-specify` 003 (không phải spec, không phải nội dung chuyên môn đã duyệt) |
| Ngày | 2026-12-03 |
| Người soạn | Agent nghiên cứu AI |
| Trạng thái | **Bản nháp — chờ founder và chuyên gia rà soát** |
| Liên quan | FR-020…FR-025 (Master Requirements v2.0), PB-003-01…08, D-09, D-18, Hiến chương I, III, IV, IX, XI; 002 FR-038 (DevelopmentDomain) |

> **Cảnh báo bắt buộc.** Toàn bộ nội dung chuyên môn trong tài liệu này (taxonomy, cấu trúc mục tiêu, nội dung mẫu)
> là **bản nháp do AI nghiên cứu soạn — CHƯA được chuyên gia kiểm định, không dùng cho trẻ thật**. Theo Hiến chương
> III và IV, chỉ nội dung ở trạng thái "Đã duyệt" bởi chuyên gia có thẩm quyền mới được dùng. Mọi nhận định về bản
> quyền/giấy phép dưới đây là **thông tin tham khảo, cần xác nhận bởi luật sư** trước khi ra quyết định thương mại.

## 0. Phương pháp nghiên cứu và mức xác minh

- Công cụ: tìm kiếm web (WebSearch). Công cụ tải trang (WebFetch) **bị chặn** trong phiên này với các host
  `www.who.int`, `ncaep.fpg.unc.edu`, `afirm.fpg.unc.edu` (không phân giải được tên miền do giới hạn mạng của phiên).
  Vì vậy các thông tin dưới đây được xác minh qua **trích đoạn kết quả tìm kiếm của trang gốc** (WHO, NICE, PubMed,
  Cochrane, nhà xuất bản), chưa đọc toàn văn mọi tài liệu. Muốn xác minh toàn văn cần cho phép các host trên.
- Ký hiệu mức xác minh trong bảng:
  - **[XM]** đã xác minh qua trang chính thức/PubMed/nhà xuất bản (trích đoạn tìm kiếm).
  - **[XM-1P]** xác minh một phần (ví dụ có thông tin nhưng chưa thấy văn bản giấy phép).
  - **[CXM]** chưa xác minh được — dựa trên hiểu biết chung của người nghiên cứu, cần kiểm tra lại.
- Không dùng API trả phí. Không sao chép nội dung/checklist của công cụ thương mại; chỉ mô tả ở mức chung.

---

## 1. Bảng nguồn

### 1.1. Bảng tổng hợp (loại, bằng chứng, bản quyền, dùng thương mại)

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

### 1.2. Danh sách 28 thực hành dựa trên bằng chứng (NCAEP 2020) — dùng làm **thẻ gắn** cho hoạt động

> Danh sách theo hiểu biết của người nghiên cứu, đã đối chiếu **một phần** qua kết quả tìm kiếm (FBA, FCT, Modeling,
> Music-Mediated, Naturalistic, Peer-Based, Parent-Implemented, AAC, Antecedent-Based, ASI®). **Cần đối chiếu báo
> cáo gốc** (ncaep.fpg.unc.edu, EBP-Report-2020.pdf) trước khi đưa vào danh mục hệ thống. Tên tiếng Việt là đề xuất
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
| **Thực hành tập trung (focused practice)** | Kỹ thuật cụ thể, có thể dạy và đo độ trung thành | Gợi ý, củng cố, phân tích nhiệm vụ, hỗ trợ trực quan, làm mẫu qua video | Danh mục **EBP tag** (mục 1.2) gắn vào hoạt động, kèm trích dẫn NCAEP |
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
| DevelopmentDomain (002) | Mã chữ in hoa do **plan 002** chốt | đề xuất bên dưới | 003 chỉ tham chiếu; nếu plan 002 chọn mã khác, 003 theo 002 |
| SkillDomain (003) | 3 chữ cái | `COM` | Có thể trùng 1–1 với DevelopmentDomain ở bản đầu, nhưng tách thực thể để mở rộng |
| SkillGroup | `<domain>.<2–4 chữ>` | `COM.REQ` | |
| Skill | `<group>.<3 số>` | `COM.REQ.001` | Số tuần tự cấp phát, không biểu thị thứ tự phát triển |
| GoalTemplate | `G-<skill>-<2 số>` | `G-COM.REQ.001-01` | Một kỹ năng có nhiều mẫu mục tiêu (mức độ/bối cảnh khác) |
| Activity | `A-<4 số>` | `A-0007` | Hoạt động có thể phục vụ nhiều kỹ năng |
| Thư viện riêng tổ chức | thêm tiền tố `ORG-` + mã ngắn tổ chức | `ORG-XYZ.COM.REQ.501` | Tránh va chạm mã hệ thống |
| Phiên bản | tách khỏi mã: `code` + `version` (số nguyên tăng) | `G-COM.REQ.001-01 v3` | Phiên bản đã duyệt bất biến (Hiến chương IX) |

### 3.3. Ánh xạ với 9 lĩnh vực DevelopmentDomain (002 FR-038) và cây đề xuất

> Mã DevelopmentDomain dưới đây là **đề xuất** để thảo luận; 002 chưa chốt mã (sẽ chốt trong plan 002 — điểm ghép
> nối duy nhất giữa 002 và 003 theo feature-dependencies).

| DevelopmentDomain (002) | Mã DD đề xuất | SkillDomain 003 | Nhóm kỹ năng (SkillGroup) đề xuất — ví dụ kỹ năng |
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
| `support_strategies` + `ebp_tags[]` | ✔ | Chiến lược hỗ trợ + thẻ EBP (mục 1.2) | Phương pháp hỗ trợ |
| `sources[]` + `evidence_level` | ✔ | Nguồn (tên, tác giả, năm, URL/DOI) + mức bằng chứng (mục 9.3) | Nguồn khoa học |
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
| `ebp_tags[]` | ✔ | Thực hành dựa trên bằng chứng (mục 1.2) | Điều kiện áp dụng/nguồn |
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

## 8. Nội dung mẫu (tự viết)

> ⚠️ **Bản nháp do AI nghiên cứu soạn — CHƯA được chuyên gia kiểm định, không dùng cho trẻ thật.**
> Chỉ dùng để minh họa cấu trúc dữ liệu và làm dữ liệu giả lập/demo (đánh dấu rõ — Hiến chương XI). Mã là mã minh
> họa. Thẻ EBP tham chiếu danh mục NCAEP 2020 (Steinbrenner et al., 2020) — chuyên gia cần đối chiếu ma trận tuổi ×
> kết cục trong báo cáo gốc. Tiêu chí số là giá trị minh họa, chưa được chuyên gia chốt.

### Mẫu 1 — Giao tiếp: Yêu cầu đồ vật ưa thích

- **Mục tiêu** `G-COM.REQ.001-01` · Lĩnh vực chính: Giao tiếp và ngôn ngữ; phụ: Tương tác xã hội.
  - *Khi* đồ vật/hoạt động trẻ thích được đặt trong tầm nhìn nhưng ngoài tầm với, *trẻ sẽ* yêu cầu bằng một phương thức
    giao tiếp (từ/âm gần đúng, cử chỉ chỉ tay, đưa thẻ hình hoặc thiết bị) hướng về người lớn, *với mức hỗ trợ* Gợi ý
    cử chỉ/hình ảnh trở xuống, *đạt* ≥ 80% cơ hội trong 3 buổi liên tiếp, với ≥ 2 người lớn.
  - Chỉ số: `TRIAL_PERCENT` + `PROMPT_LEVEL`. Kỹ năng nền: thể hiện ưa thích đồ vật; chú ý tới người lớn trong ≥ vài giây.
  - Khái quát: ở nhà khi ăn nhẹ/chơi. Duy trì: kiểm tra sau 2 tuần.
- **Hoạt động** `A-0001` "Trong tầm nhìn, ngoài tầm với" · Bối cảnh: trung tâm 1-1, gia đình.
  - Vật liệu: 3–5 đồ vật/đồ ăn nhẹ trẻ thích (theo hồ sơ sở thích), hộp trong suốt có nắp hoặc kệ cao.
  - Các bước: (1) Chọn đồ trẻ thích; (2) Đặt trong hộp trong suốt/kệ cao, trẻ nhìn thấy; (3) Chờ 3–5 giây xem trẻ có tự
    yêu cầu; (4) Nếu chưa, đưa gợi ý theo thang từ ít đến nhiều (cử chỉ chỉ vào thẻ → làm mẫu từ/cử chỉ → hỗ trợ thể
    chất nhẹ đưa thẻ); (5) Ngay khi trẻ yêu cầu, đưa đồ vật kèm gọi tên ("Bóng!"); (6) Lặp lại tự nhiên, tạo 5–10 cơ hội
    rải trong hoạt động.
  - Điều chỉnh: dễ hơn — chấp nhận bất kỳ phương thức nào; khó hơn — yêu cầu 2 từ ("bóng nữa"), hoặc yêu cầu với
    người lớn ở xa.
  - Theo sở thích: nhóm "đồ vật" → đồ chơi; "giác quan" → bong bóng xà phòng, đồ chơi phát sáng; "nhân vật" → hình nhân vật.
  - EBP: Can thiệp trong bối cảnh tự nhiên (EBP-NI), Gợi ý (EBP-PP), Trì hoãn thời gian (EBP-TD), Củng cố (EBP-R), AAC
    (EBP-AAC) khi phù hợp. Nguyên tắc NDBI (Schreibman et al., 2015).
  - An toàn: đồ ăn phù hợp độ tuổi, kiểm tra dị ứng với gia đình; không dùng vật nhỏ gây hóc.
  - Hướng dẫn tại nhà: "Đặt bánh/đồ chơi bé thích ở chỗ bé thấy nhưng chưa lấy được. Chờ bé ra hiệu, nói hoặc chỉ, rồi
    đưa ngay và nói tên đồ vật."

### Mẫu 2 — Tương tác xã hội: Đáp lại khi được gọi tên

- **Mục tiêu** `G-SOC.RSP.001-01`: *Khi* người lớn quen gọi tên trẻ từ khoảng cách 1–2 m trong lúc trẻ đang chơi, *trẻ
  sẽ* quay đầu hoặc nhìn/hướng người về phía người gọi trong ≤ 5 giây, *độc lập*, *đạt* ≥ 4/5 cơ hội trong 3 buổi liên
  tiếp, với ≥ 2 người.
  - Chỉ số: `LATENCY` (chọn khoảng) + `TRIAL_PERCENT`. Lưu ý văn hóa: chấp nhận định hướng cơ thể/đáp lời thay cho giao
    tiếp mắt.
- **Hoạt động** `A-0002` "Gọi tên – có điều thú vị": người lớn gọi tên một lần (không lặp liên tục), khi trẻ quay lại thì
  ngay lập tức đưa ra điều trẻ thích (thổi bong bóng, cù nhẹ nếu trẻ thích, đưa đồ chơi). Nếu trẻ không quay lại sau 5
  giây: tiến gần hơn, gọi kèm cử chỉ/vật trẻ thích ngang tầm mắt; giảm dần hỗ trợ. 5–8 cơ hội/buổi, xen giữa hoạt động.
  - EBP: EBP-NI, EBP-PP, EBP-R, EBP-PII (khi hướng dẫn phụ huynh).
  - An toàn/lưu ý: không gọi tên để rồi đưa ra yêu cầu khó chịu ngay sau đó (tránh tên gắn với trải nghiệm tiêu cực);
    nếu trẻ không đáp ứng âm thanh nói chung, chuyên gia cân nhắc đề nghị gia đình kiểm tra thính lực (chuyển tuyến
    do chuyên gia quyết định, phần mềm không kết luận).

### Mẫu 3 — Chơi: Chơi luân phiên đơn giản với người lớn

- **Mục tiêu** `G-PLY.SOC.001-01`: *Trong* trò chơi hai người với một đồ chơi (lăn bóng, xếp tháp), *trẻ sẽ* thực hiện
  lượt của mình và chờ lượt người lớn, duy trì ≥ 4 lượt trao đổi liên tiếp, *với mức hỗ trợ* Gợi ý lời nói trở xuống,
  *trong* 3 buổi liên tiếp.
  - Chỉ số: `FREQUENCY` (số lượt liên tiếp tối đa) + `PROMPT_LEVEL`.
- **Hoạt động** `A-0003` "Lăn bóng qua lại": ngồi đối diện, khoảng 1 m; người lớn nói "lượt cô – lượt con", lăn bóng; dùng
  thẻ "lượt của…" (hỗ trợ trực quan) nếu cần; khen cụ thể khi trẻ chờ. Khó hơn: thêm bạn thứ ba (dạy qua bạn). Dễ hơn:
  bắt đầu với 2 lượt rồi để trẻ chơi tự do.
  - EBP: EBP-NI, EBP-VS, EBP-MD, EBP-PBII (biến thể nhóm). Bối cảnh: trung tâm, gia đình.
  - An toàn: bóng mềm, không gian trống.

### Mẫu 4 — Tự phục vụ: Rửa tay theo các bước

- **Mục tiêu** `G-SLF.HYG.001-01`: *Khi* được nhắc "đi rửa tay" trước bữa ăn tại bồn rửa quen thuộc, *trẻ sẽ* thực hiện
  chuỗi rửa tay (theo phân tích nhiệm vụ của hoạt động A-0004) *với* mọi bước ở mức Độc lập hoặc Gợi ý hình ảnh, *đạt*
  100% bước trong 3 lần liên tiếp, ở ≥ 2 bồn rửa (trung tâm và nhà).
  - Chỉ số: `TASK_ANALYSIS`.
- **Hoạt động** `A-0004` "Rửa tay với bảng hình": bảng hình các bước (tự chụp/vẽ) dán cạnh bồn: mở vòi → làm ướt tay →
  lấy xà phòng → xoa lòng bàn tay, mu bàn tay, kẽ ngón → xả nước → khóa vòi → lau khô. Dạy theo chuỗi (thuận hoặc
  ngược — chuyên gia chọn), giảm dần hỗ trợ từng bước; có thể dùng video tự quay làm mẫu (không quay trẻ thật khi chưa
  có đồng ý; dùng video người lớn).
  - EBP: EBP-TA, EBP-VS, EBP-VM, EBP-PP, EBP-R.
  - An toàn: kiểm tra nhiệt độ nước (tránh bỏng), sàn chống trơn, ghế bục vững; xà phòng phù hợp da trẻ.
  - Văn hóa: điều chỉnh theo loại vòi/bồn ở nhà (vòi gạt, chậu nước).

### Mẫu 5 — Kỹ năng học tập: Bắt chước hành động với đồ vật

- **Mục tiêu** `G-LRN.IMI.001-01`: *Khi* người lớn làm mẫu một hành động với đồ vật (gõ trống, cho khối vào hộp, đẩy xe)
  và nói "con làm đi", *trẻ sẽ* bắt chước hành động trong ≤ 5 giây, *với mức hỗ trợ* Gợi ý cử chỉ trở xuống, *đạt* ≥ 80%
  cơ hội trên ≥ 5 hành động khác nhau trong 3 buổi liên tiếp.
  - Chỉ số: `TRIAL_PERCENT` + `PROMPT_LEVEL`.
- **Hoạt động** `A-0005` "Làm theo cô": có hai bộ đồ vật giống nhau (một của người lớn, một của trẻ); ưu tiên hành động
  vui, có hiệu ứng (âm thanh, chuyển động); xen kẽ hành động trẻ đã biết và hành động mới (tạo đà). Có thể nhúng vào
  bài hát.
  - EBP: EBP-MD, EBP-PP, EBP-R, EBP-BMI, EBP-MMI (biến thể bài hát).
  - An toàn: đồ vật kích thước lớn hơn mức nguy cơ hóc; giám sát chặt.

### Mẫu 6 — Khả năng thích nghi: Chuyển tiếp giữa hoạt động bằng lịch trình hình ảnh

- **Mục tiêu** `G-ADP.TRN.001-01`: *Khi* người lớn báo kết thúc hoạt động và chỉ vào lịch trình hình ảnh, *trẻ sẽ* đến
  hoạt động tiếp theo trong ≤ 1 phút mà không cần hỗ trợ thể chất, *đạt* ≥ 4/5 lần chuyển tiếp trong 3 buổi liên tiếp.
  - Chỉ số: `LATENCY` + `PROMPT_LEVEL`.
- **Hoạt động** `A-0006` "Lịch trình hình ảnh và báo trước": lịch 3–5 hình (ảnh thật hoặc hình vẽ tự làm) theo thứ tự buổi
  học; báo trước "còn 2 phút" (có thể dùng đồng hồ cát); mời trẻ gỡ/lật hình đã xong; hoạt động kế tiếp ưu tiên xen
  hoạt động trẻ thích (luân phiên khó – thích).
  - EBP: EBP-VS, EBP-ABI, EBP-PP. Nguyên tắc cấu trúc trực quan phổ biến trong giáo dục có cấu trúc (không gọi là "TEACCH").
  - Lưu ý: nếu chuyển tiếp thường dẫn đến hành vi thách thức nghiêm trọng, chuyên gia đánh giá riêng (không xử lý chỉ
    bằng hoạt động này).

### Mẫu 7 — Điều hòa cảm xúc: Xin nghỉ bằng thẻ khi cần

- **Mục tiêu** `G-EMO.HLP.001-01` *(gắn cờ: cần chuyên gia lựa chọn — liên quan hành vi)*: *Khi* có dấu hiệu mệt/khó chịu
  trong hoạt động (do chuyên gia mô tả cho từng trẻ ở IEP), *trẻ sẽ* xin nghỉ bằng cách đưa/chạm thẻ "nghỉ" hoặc nói
  "nghỉ", *với mức hỗ trợ* Gợi ý cử chỉ trở xuống, *đạt* ≥ 80% tình huống được ghi nhận trong 2 tuần.
  - Chỉ số: `FREQUENCY` (số lần xin nghỉ phù hợp) + `PROMPT_LEVEL`.
- **Hoạt động** `A-0007` "Thẻ nghỉ": chuẩn bị góc nghỉ yên tĩnh; dạy khi trẻ **bình tĩnh** trước (thực hành trong trò
  chơi), sau đó nhắc dùng thẻ khi bắt đầu thấy dấu hiệu sớm; luôn chấp nhận yêu cầu nghỉ (thời gian ngắn, có hẹn
  giờ trực quan) rồi quay lại hoạt động với nhiệm vụ dễ.
  - EBP: EBP-FCT, EBP-VS, EBP-AAC, EBP-SN (câu chuyện xã hội cho trẻ lớn hơn).
  - An toàn: góc nghỉ không khóa, có người giám sát; không dùng như hình phạt (không phải "phòng cách ly").
  - Giới hạn: FCT thường dựa trên đánh giá chức năng hành vi (EBP-FBA) do chuyên gia thực hiện; hoạt động này không
    thay thế kế hoạch hỗ trợ hành vi.

> Lĩnh vực **Vận động** và **Nhu cầu hỗ trợ cảm giác** chưa có mẫu: đề xuất chuyên gia (ưu tiên nhà trị liệu hoạt động)
> viết trực tiếp vì rủi ro an toàn và giới hạn chuyên môn cao hơn.

Nguồn tham chiếu thực hành của các mẫu: Steinbrenner et al. (2020) NCAEP — https://ncaep.fpg.unc.edu/ ; Schreibman et al.
(2015) — https://doi.org/10.1007/s10803-015-2407-8 ; Ganz et al. (2012) — https://doi.org/10.1007/s10803-011-1212-2 ;
Sandbank et al. (2023) BMJ — https://pubmed.ncbi.nlm.nih.gov/37963634/ .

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

### 9.3. Thang mức bằng chứng nội bộ (đề xuất, cần founder + chuyên gia duyệt)

| Mức | Ý nghĩa | Ví dụ nguồn |
|---|---|---|
| A | Thực hành có trong danh mục EBP (NCAEP 2020) **và**/hoặc được tổng quan hệ thống/phân tích gộp ủng hộ cho kết cục liên quan | Gợi ý, củng cố, hỗ trợ trực quan; NDBI (Sandbank 2023) |
| B | Có nghiên cứu bình duyệt hỗ trợ nhưng chưa đạt tiêu chí A, hoặc bằng chứng chất lượng thấp | Một số biến thể chương trình |
| C | Đồng thuận chuyên gia/thực hành tốt, chưa có nghiên cứu trực tiếp | Điều chỉnh văn hóa địa phương |
| D | Kinh nghiệm nội bộ trung tâm, chưa kiểm chứng | Chỉ cho thư viện riêng tổ chức; AI không dùng (đề xuất) |

### 9.4. Quy trình (khớp FR-024)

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
| Q2 | Duyệt taxonomy 9 lĩnh vực → nhóm → kỹ năng và định dạng mã (mục 3); thống nhất mã DevelopmentDomain với plan 002 | Founder + chuyên gia; agent 002/003 | Contract chung 002–003 |
| Q3 | Thang mức bằng chứng A–D (9.3) có dùng không? Nội dung mức D có cho AI dùng ở R4? | Founder + chuyên gia | Hiến chương IV, 010 |
| Q4 | Tiêu chí đạt mặc định (ví dụ 80% × 3 buổi, ≥ 5 cơ hội/buổi, duy trì sau 2–4 tuần) — giá trị chuẩn của trung tâm là gì? | Chuyên gia | 004, 007 |
| Q5 | Thuật ngữ tiếng Việt chuẩn: prompt (gợi ý/nhắc/hỗ trợ), 5 mức D-18, tên 28 EBP | Chuyên gia | UX, báo cáo |
| Q6 | R1 có đưa mục tiêu liên quan hành vi thách thức/FCT không, hay chỉ mục tiêu kỹ năng tích cực? | Founder + chuyên gia hành vi | An toàn chuyên môn |
| Q7 | Lĩnh vực Cảm giác và Vận động miệng/ăn uống: chỉ "điều chỉnh môi trường + chuyển tuyến" hay có mục tiêu can thiệp? | Chuyên gia (OT/SLP) | Phạm vi nội dung |
| Q8 | Có muốn xin phép WHO dùng tài liệu CST (giấy phép NC) hoặc mua giấy phép quốc tế NICE không, hay chỉ trích dẫn? | Founder (+ luật sư) | Pháp lý, chi phí |
| Q9 | Cần luật sư xác nhận: (a) ranh giới ý tưởng vs hình thức thể hiện theo Luật SHTT VN; (b) dùng tên thực hành/nhãn hiệu (PECS®, TEACCH®, ASI®) trong thẻ; (c) điều khoản trách nhiệm khi trung tâm tự tải nội dung vào thư viện riêng | Luật sư | Rủi ro bản quyền |
| Q10 | Có cho phép ghi "trẻ đang dùng PECS/chương trình X" như dữ liệu hồ sơ (do chuyên gia nhập) không? | Founder | 002/004 |
| Q11 | Thư viện chung toàn hệ thống do ai sở hữu và bảo trì sau khi bán cho trung tâm độc lập (nội dung do chuyên gia chuỗi 7 chi nhánh viết)? Quyền tác giả/hợp đồng với tác giả? | Founder + luật sư | Thương mại (R5) |
| Q12 | Có hợp tác thẩm định với cơ sở đào tạo giáo dục đặc biệt tại VN (ví dụ khoa giáo dục đặc biệt của trường sư phạm) để kiểm chứng độc lập (Hiến chương: kiểm chứng với trung tâm độc lập)? | Founder | Chất lượng, uy tín |
| Q13 | Cho phép mở các host `www.who.int`, `ncaep.fpg.unc.edu`, `afirm.fpg.unc.edu` để xác minh toàn văn (danh sách 28 EBP, điều khoản AFIRM, Thông tư 03/2018)? | Founder | Độ tin cậy nghiên cứu |

---

## 10. Tài liệu tham khảo (URL, năm)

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
