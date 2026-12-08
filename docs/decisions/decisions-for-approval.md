# Quyết định của Founder — Đã duyệt & Đang chờ (Pending)

**Cập nhật:** 2026-12-06 (quyết định founder cho Feature 002: D-02, D-31, D-32; lần 2: D-33 FQ-1 → FQ-7, D-34 contract 001 + UX 002; lần 3: D-35 hàm DB kiểm soát cho gộp/xóa, D-36 chi nhánh đích; 2026-12-08: D-37 E2E trên CI, D-38 mã chi nhánh, D-39 quyền export, D-40 gộp có xem trước, D-41 quản lý người giám hộ)
Quy ước trạng thái: ✅ **Đã duyệt** · ⏳ **Pending** (chưa được duyệt, không được coi là quyết định).
Cách trả lời nhanh: "D-02: đồng ý; D-07: phương án B; …".

Chỉ liệt kê các quyết định thuộc nhóm founder cần duyệt (mục 17 Master Requirements): phạm vi, kiến
trúc, bảo mật và quyền riêng tư, đề xuất giáo dục, tích hợp bên ngoài, ngân sách, production.

---

## Phần A1 — Quyết định đã duyệt

| Mã | Quyết định đã duyệt | Điều kiện/ghi chú kèm theo | Đã phản ánh tại |
|---|---|---|---|
| ✅ **D-01** | Giữ thứ tự feature 001–013, triển khai theo Release. Không loại bỏ chức năng; chức năng chưa cần cho MVP giữ ở Release sau. FR-031 (AI nháp IEP) ở R4 | — | `product-backlog.md` |
| ✅ **D-03** | MVP = Release 0 → Release 3 | Phải phân biệt rõ chức năng **bắt buộc để pilot** và chức năng **có thể trì hoãn**. Không phát triển tất cả cùng lúc | `mvp-scope.md` §2–3 |
| ✅ **D-04** | TypeScript cho frontend và backend, PostgreSQL, Modular Monolith | **AI integration là module độc lập** với contract có phiên bản, để sau này có thể thay bằng service Python nếu thực sự cần | `architecture-proposal.md` §4, §7 |
| ✅ **D-05** | **Ưu tiên** cloud tại Việt Nam | **Chưa là kết luận pháp lý.** Bắt buộc có bảng đánh giá vị trí lưu trữ, backup, nhà cung cấp, dữ liệu xuyên biên giới, nghĩa vụ pháp lý trước khi đưa dữ liệu thật vào | `docs/legal/data-residency-assessment.md` |
| ✅ **D-08** | Chọn nhà cung cấp AI dựa trên evaluation thực nghiệm. Không khóa cứng nhà cung cấp. Model chi phí thấp cho trích xuất, phân loại, tổng hợp; model mạnh chỉ khi thực sự cần | Đổi provider không được phải sửa nghiệp vụ lõi. **Bổ sung 2026-12-02:** AI Provider Abstraction cho 5 loại tác vụ (STT, trích xuất, tạo báo cáo, đề xuất IEP, phân tích tiến bộ), mỗi tác vụ chọn provider/model riêng; benchmark theo 7 tiêu chí; đánh giá thêm STT mã nguồn mở/tự host theo tổng chi phí sở hữu | `ai-cost-model.md`, kiến trúc §7 |
| ✅ **D-11** | Có email: đăng nhập bằng email. Giáo viên/phụ huynh không có email: quản lý cấp tên đăng nhập. Đặt lại mật khẩu an toàn. Không bắt phụ huynh tạo email mới | — | Spec 001 FR-011, FR-013 |
| ✅ **D-13** | Tách riêng chi phí: công cụ phát triển, API AI cho sản phẩm, hạ tầng, nhân sự. Có bảng phân bổ, giới hạn chi tiêu, dự phòng. Không tự động dùng hết ngân sách | **Nguyên tắc đã duyệt; con số phân bổ đang Pending (D-13b)** | `docs/business/budget-allocation.md` |
| ✅ **D-16** | MFA bắt buộc: Quản trị viên SaaS, Chủ trung tâm, người có quyền quản trị dữ liệu/phân quyền. Vai trò khác tùy chọn, có biện pháp bảo vệ tài khoản và hỗ trợ bật MFA | Ở R0, "người có quyền phân quyền" gồm Quản lý chi nhánh | Spec 001 FR-014 |
| ✅ **D-17** | Hết hạn khi không hoạt động: Giáo viên, Chuyên gia 7 ngày. Phụ huynh 14 ngày. Chủ trung tâm và quản trị viên 12 giờ. Thời hạn tuyệt đối cấu hình được. Thu hồi phiên khi đổi mật khẩu hoặc phát hiện rủi ro | Hành chính/Kế toán: founder chưa đồng ý 7 ngày (2026-12-02); được thay bằng đề xuất D-17c | Spec 001 FR-017 |
| ✅ **D-21** | Cổng pháp lý + bảo mật bắt buộc trước khi design partner dùng Release 1 với dữ liệu trẻ thật. Trước đó chỉ dữ liệu giả lập hoặc đã ẩn danh phù hợp | Ẩn danh phải được rà soát trong NB-03 | `mvp-scope.md` §4 |
| ✅ **D-15** | 1 database PostgreSQL dùng chung + Row-Level Security (2026-12-02) | RLS là lớp **bắt buộc nhưng không duy nhất**. Tách biệt tenant trên 11 kênh. Role ứng dụng không có BYPASSRLS, không sở hữu bảng, bảng tenant bật FORCE RLS. Tác vụ nền có ngữ cảnh tường minh, không mặc định dùng role đặc quyền. Có test cho ngữ cảnh thiếu/sai/giả mạo | Hiến chương VI (nháp 1.2.0), spec 001 FR-021a, FR-022b, plan |
| ✅ **D-20** | Chi phí AI dưới 10% doanh thu là **mục tiêu tối ưu dài hạn** (2026-12-02) | Không được đánh đổi độ chính xác hoặc bảo mật để đạt mục tiêu | Hiến chương X (nháp 1.2.0) |
| ✅ **D-26** | Thực hiện thực nghiệm E1 (STT) và E2 (trích xuất) với tổng chi phí ≤ 800.000 đ, chỉ dùng dữ liệu giả lập (2026-12-02) | **Phải báo founder xác nhận trước** khi cần API key hoặc phát sinh thanh toán thực tế | `docs/business/ai-evaluation-plan.md` |
| ✅ **D-27** | Quản lý chi nhánh được mời/gán vai trò Phụ huynh trong chi nhánh được phân quyền (2026-12-02) | Vai trò Phụ huynh **không** cấp quyền xem hồ sơ trẻ. Quyền xem trẻ chỉ có sau khi quan hệ giám hộ được xác minh (feature 002); có quy trình thu hồi; có audit; không cấp quyền ngoài phạm vi đã xác nhận | Spec 001 FR-008a; backlog 002 |
| ✅ **D-28** | Định hướng sản phẩm: sản phẩm thương mại đầy đủ theo Master Requirements, triển khai theo feature/release; thứ tự ưu tiên 8 mục; kiểm chứng với 7 chi nhánh và trung tâm độc lập (2026-12-02) | Cách diễn giải thứ tự ưu tiên so với nguyên tắc bảo mật đang chờ founder xác nhận (M-2) | Hiến chương (nháp 1.2.0) |
| ✅ **D-17c** | Mô hình phiên — **duyệt có điều kiện** (2026-12-02): tách rõ **session** (bản ghi phía máy chủ), **access token** (15 phút) và **refresh token** (xoay vòng, dùng một lần). Phiên thường 12 giờ. "Ghi nhớ thiết bị" chỉ cho Giáo viên, Chuyên gia, Phụ huynh: idle 7 ngày, absolute tối đa 30 ngày. Hành chính/Kế toán và vai trò quản trị không được dùng "ghi nhớ". QT SaaS chặt hơn | Bắt buộc thu hồi khi phát hiện token reuse, đổi mật khẩu, đặt lại MFA, thu hồi quyền truy cập. Xác thực lại cho thao tác nhạy cảm. **Không lưu token dài hạn ở nơi JavaScript đọc được** (localStorage, sessionStorage, IndexedDB). Tránh bắt giáo viên đăng nhập/MFA nhiều lần không cần thiết | Spec FR-017; research R-05; contracts |
| ✅ **D-24** | Khôi phục tài khoản 3 cấp — **duyệt về nguyên tắc** (2026-12-02), tối ưu cho startup nhỏ: C1 tự phục vụ (ưu tiên mã khôi phục + phương thức xác thực dự phòng); C2 tổ chức hỗ trợ trong phạm vi được phép; C3 cho tài khoản mất toàn bộ phương thức hoặc tài khoản đặc quyền | C3: không cho một QT SaaS đơn phương chiếm tài khoản; kiểm soát hai người phải thật sự độc lập; không dùng mã chia đôi nếu một người vẫn truy cập được cả hai phần qua DB/log/hệ thống thông báo/hạ tầng. **Kết quả đánh giá: C3 chưa kích hoạt trong pilot** (xem dưới) | Spec FR-013 → FR-013e |
| ✅ **D-25** | Dùng dữ liệu giả lập và dữ liệu **thực sự** ẩn danh (2026-12-02). Phân biệt 4 loại: giả lập (synthetic), ẩn danh (anonymized), bí danh hóa (pseudonymized), dữ liệu cá nhân. Thay tên bằng ID **không** phải ẩn danh | Trước cổng pháp lý: chỉ dữ liệu giả lập, hoặc dữ liệu được NB-03 xác nhận đủ điều kiện | Hiến chương II (1.2.0) |
| ✅ **D-29** | Nghiên cứu cả STT tự host và STT thương mại; **ưu tiên giọng tổng hợp + kịch bản giả lập** (2026-12-02) | Giọng người lớn tình nguyện chỉ khi có đồng ý phù hợp, mục đích rõ ràng và đã kiểm tra chính sách dữ liệu của provider. **Không dùng giọng trẻ.** Không gọi API trả phí/dùng API key khi founder chưa xác nhận. Trần 800.000 đ | `docs/business/ai-evaluation-plan.md` |
| ✅ **D-23** | Hiến chương v1.2.0 — **phê chuẩn chính thức** (2026-12-02), kèm làm rõ: quy định về dữ liệu thật của trẻ áp dụng cho dev/test/benchmark và hoạt động chưa qua G3, không phải lệnh cấm vĩnh viễn trong production; kèm M-1 (áp dụng D-25), M-2 (an toàn trẻ, bảo mật, quyền riêng tư là điều kiện bắt buộc; thứ tự ưu tiên chỉ áp dụng giữa các phương án đã đạt), M-3 (hết quota AI không làm gián đoạn chức năng không phụ thuộc AI) | Đã phê chuẩn 2026-12-02 | `.specify/memory/constitution.md` |
| ✅ **D-24a** | Số lượng Chủ TT: trước mắt **khuyến nghị + cảnh báo**; có cấu hình bắt buộc ≥ 2 Chủ TT hoặc 2 người có thẩm quyền phù hợp cho tương lai, mặc định tắt (2026-12-02) | Không cản trở đăng ký của trung tâm nhỏ | Spec FR-013e |
| ✅ **D-22** | Bảo vệ nhánh `main` — **đồng ý về nguyên tắc** (2026-12-02): không push trực tiếp vào main; merge qua PR; bắt buộc CI xanh; không merge khi còn lỗi bảo mật nghiêm trọng; kiểm tra gói GitHub có hỗ trợ không | **Không tự ý thay đổi cấu hình repository từ xa** khi founder chưa cho phép | Quy trình làm việc |
| ✅ **D-02** | Quyền dữ liệu: **phương án A có bổ sung** (2026-12-03). 002 (R1) PHẢI có: (1) đồng ý theo từng mục đích; (2) phiên bản nội dung đồng ý; (3) người đồng ý, người ghi nhận, thời điểm; (4) ghi nhận rút đồng ý; (5) kiểm tra căn cứ xử lý trước tác vụ cần đồng ý; (6) chặn xử lý AI khi chưa đủ điều kiện; (7) audit trail; (8) quy trình tiếp nhận yêu cầu truy cập/chỉnh sửa/xuất/xóa; (9) runbook thủ công cho phần chưa tự động hóa. **Feature 014** (R3) làm phần nâng cao: vòng đời dữ liệu, lưu giữ, tự phục vụ, xử lý yêu cầu nâng cao | Không dời nghĩa vụ bảo vệ dữ liệu sang 014. Nội dung pháp lý, thời hạn, cơ sở xử lý phải xác nhận trước G3 (NB-03); không tự kết luận tuân thủ pháp luật | Spec 002 Clarifications, FR-015 → FR-018b |
| ✅ **D-31** | Quyền xem hồ sơ khám (S3) — **phương án A có giới hạn** (2026-12-03): Chuyên gia được phân công xem đầy đủ theo nhiệm vụ; Chủ TT/QL chi nhánh chỉ xem đầy đủ khi có quyền phù hợp và mục đích nghiệp vụ cần thiết; Giáo viên mặc định chỉ xem khuyến nghị, nhu cầu hỗ trợ, lưu ý an toàn, điểm mạnh, sở thích; Hành chính/Kế toán chỉ thông tin hành chính; Phụ huynh chỉ trẻ có quan hệ đã xác minh, trong phạm vi chia sẻ; QT SaaS không mặc định có quyền | Thực thi ở backend **và** database, không chỉ UI. Mọi truy cập hồ sơ nhạy cảm có audit. AI dùng dữ liệu tối thiểu; bí danh hóa không gọi là ẩn danh | Spec 002 FR-033 → FR-033b, ma trận quyền 002 |
| ✅ **D-32** | Xác minh quan hệ giám hộ — **phương án A có hỗ trợ import hàng loạt** (2026-12-03): nhập trẻ, người giám hộ, quan hệ từ Excel; quan hệ nhập mặc định chưa xác minh; QL chi nhánh hoặc Chủ TT xác minh; nhiều người giám hộ ↔ nhiều trẻ; có thu hồi và xử lý thay đổi quan hệ | Không cấp quyền tự động vì trùng email/SĐT/tên. Không lưu bản sao giấy tờ định danh không cần thiết. Xác minh dựa trên hồ sơ nhập học cũ hoặc hàng loạt chỉ dùng sau khi kiểm chứng với 7 chi nhánh và chuyên gia pháp lý, trước dữ liệu thật. Bổ sung cho D-27 | Spec 002 FR-027 → FR-028, FR-056 |
| ✅ **D-33** | Feature 002 — trả lời FQ-1 → FQ-7 (2026-12-03, lần 2). **FQ-1** đồng ý phạm vi xem của Giáo viên được phân công (cơ bản cần thiết, điểm mạnh, sở thích, động lực, nhu cầu hỗ trợ, lưu ý an toàn, cách hỗ trợ hữu ích, hoạt động đã áp dụng, hồ sơ phát triển theo nhiệm vụ, khuyến nghị đã chia sẻ); không mặc định xem hồ sơ khám đầy đủ, thông tin gia đình nhạy cảm. **FQ-2** đồng ý có điều kiện: Chuyên gia phụ trách xem đầy đủ; Chuyên gia tư vấn/Chủ TT/QL chỉ mở khi đủ quyền phù hợp + mục đích hợp lệ + phạm vi trẻ + lý do + thời hạn 30 phút + audit; **nhập lý do không tạo quyền**. **FQ-7** đồng ý: giáo viên chỉ thấy khuyến nghị sau khi Chuyên gia phụ trách xác nhận và chia sẻ; lưu liên kết tới nguồn và phiên bản gốc. **FQ-4/6** rút đồng ý: phân 5 nhóm (an toàn thiết yếu, hồ sơ khám, giáo dục, AI, lịch sử theo nghĩa vụ); lưu ý an toàn thiết yếu chỉ tiếp tục hiển thị tối thiểu khi căn cứ đã xác nhận, "cần rà soát", có người chịu trách nhiệm, không tự xóa; kiểm tra lại căn cứ khi job chạy; dừng job khi rút. **FQ-3** chỉ nhập S2 khi có căn cứ; không âm thầm bỏ; preview + lý do + báo cáo; nhập lại idempotent; không lưu giá trị bị từ chối trong staging/log/báo lỗi. **FQ-5** ClamAV tối ưu chi phí: hàng đợi, giới hạn đồng thời, cách ly, chỉ tệp đã quét sạch mới dùng được, benchmark trước khi đề xuất nâng RAM | Quy tắc pháp lý cụ thể của rút đồng ý chờ NB-03 trước G3; cơ chế kỹ thuật làm ngay với dữ liệu giả lập. Không phát sinh chi phí hạ tầng trước khi founder duyệt kết quả benchmark | Spec 002 Clarifications lần 3, FR-017b, FR-018c, FR-033a, FR-033c, FR-051a, FR-056; plan; tasks T175–T189 |
| ✅ **D-34** | Feature 002 — **contract 001 và UX** (2026-12-03, lần 2). Đồng ý định hướng 7 thay đổi contract 001; trước khi triển khai có bảng (cũ, mới, lý do, module, tương thích ngược, regression test) trong plan. UX ưu tiên trải nghiệm hơn CRUD: tổng quan giáo viên một màn hình; góc nhìn chuyên gia phục vụ IEP 004; màn hình quản lý; phụ huynh chỉ data contract + quyền cho 009; mobile-first, tối thiểu trường bắt buộc, lưu nháp; không nhập lại, không thuật ngữ kỹ thuật, không xếp hạng trẻ/giáo viên; ảnh chụp giao diện sau mỗi nhóm chức năng | Bổ sung tương thích ngược đúng phạm vi → không cần hỏi lại; **breaking change hoặc đổi chính sách bảo mật đã duyệt → trình founder**. Sau khi analyze không còn Blocker/Critical/High → được `/speckit-implement` | Plan 002 §"Thay đổi contract 001"; spec FR-009a, FR-081a, FR-083, FR-083b, DoD 10 |
| ✅ **D-35** | Feature 002 — **gộp hồ sơ trùng, xóa hồ sơ tạo nhầm (FR-006, FR-064) bằng hàm database kiểm soát** (2026-12-06). Cho phép một số hàm SECURITY DEFINER hẹp được vượt khóa chỉ-ghi-thêm/không-sửa cho đúng các việc: gộp hồ sơ (chuyển toàn bộ dữ liệu con sang hồ sơ giữ lại), xóa hồ sơ tạo nhầm ≤ 7 ngày, xóa/hạn chế dữ liệu theo yêu cầu (FR-064), dọn tệp export hết hạn | Mỗi hàm: phạm vi một trẻ/một tổ chức, xác thực lại, ghi audit (không ghi nội dung cá nhân), có test isolation/quyền; không mở đường ghi chung | Spec FR-006, FR-064; plan "Ghi chú triển khai" |
| ✅ **D-36** | Feature 002 — **chi nhánh đích khi chuyển trẻ (FR-078)** (2026-12-06). Khi chọn chi nhánh đích, quản lý chi nhánh nguồn thấy **mã + tên các chi nhánh đang hoạt động** trong cùng trung tâm | Chỉ cho mục đích chọn chi nhánh đích; không lộ trẻ, nhân viên, số liệu | contracts/api-v1.md `GET /branches?purpose=transfer_target` |
| ✅ **D-37** | Feature 002 — **E2E toàn hệ thống TC-19 chạy trên CI** (2026-12-08). Frontend, backend, PostgreSQL, worker thật; chỉ dữ liệu giả lập; đủ 7 bước qua giao diện | Chỉ chạy cho PR (mở/cập nhật, không phải mọi commit WIP); cache + tái dùng build; hủy lần chạy cũ khi có commit mới. Repo công khai → runner chuẩn của GitHub Actions miễn phí; nếu dự kiến vượt hạn mức miễn phí phải báo trước | `.github/workflows/ci.yml`; tasks T190 |
| ✅ **D-38** | Feature 002 — **mã chi nhánh** (2026-12-08, thay phần "mã" còn treo của D-36). Mã duy nhất trong tổ chức, hệ thống tự sinh mặc định (CN001…), người có quyền sửa được, kiểm tra định dạng + trùng, audit khi đổi | Không làm khóa chính, không dùng trong quan hệ dữ liệu; migration an toàn cho chi nhánh hiện có; hiển thị mã + tên ở chuyển chi nhánh; dùng trong tìm kiếm, lọc, nhập/xuất phù hợp; chạy regression 001 | Spec 002 FR-078a; tasks T191–T192 |
| ✅ **D-39** | Feature 002 — **kiểm tra quyền ở mọi bước của export** (2026-12-08). Kiểm tra khi yêu cầu, khi job chạy, khi cấp liên kết tải, khi tải thật; quyền đổi mà nội dung không còn phù hợp → từ chối tải, yêu cầu tạo lại | Áp dụng cho export danh sách, theo chi nhánh, bí danh hóa, gói trọn bộ một trẻ và export liên quan của 001. **Trẻ đã nghỉ:** người có thẩm quyền xem hồ sơ lịch sử khi có căn cứ xử lý; không mặc định cho giáo viên hết phân công; không cấp quyền vì từng phụ trách; kiểm tra quan hệ giám hộ + quyền hiện tại; xử lý rút đồng ý theo mục đích; audit. Rút đồng ý không tự động là căn cứ xóa toàn bộ hay tiếp tục dùng toàn bộ. Quy tắc pháp lý cụ thể xác nhận trước G3 (NB-03) | Spec FR-065a, FR-007a; tasks T193–T194 |
| ✅ **D-40** | Feature 002 — **gộp hồ sơ có xem trước và xử lý mâu thuẫn** (2026-12-08, thay quy tắc "hồ sơ giữ lại luôn thắng" ở bản trước). Xem trước: hồ sơ giữ lại/bị gộp, giống nhau, thiếu, mâu thuẫn, lịch sử sẽ chuyển, quyền/quan hệ cần xem xét. Giống → giữ; hồ sơ chính trống → bổ sung khi phù hợp; khác nhau → người có quyền chọn | Không ghi đè hồ sơ khám đã xác minh; không mất lịch sử đánh giá; giữ nguồn và người tạo; không tự hợp nhất đồng ý; không tự mở rộng quyền; quan hệ giám hộ cần kiểm tra/xác minh. Chỉ người có quyền, không khác tổ chức, xác nhận trước, transaction, audit, chống thao tác đồng thời; tách sau gộp theo runbook đã duyệt. Giao diện đơn giản, không làm công cụ xử lý trùng phức tạp | Spec FR-006, FR-006a; tasks T195–T196 |
| ✅ **D-41** | Feature 002 — **quản lý người giám hộ sau khi tạo hồ sơ** (2026-12-08, bắt buộc trong 002). Tab Người giám hộ: thêm, tìm người đã có trong phạm vi được phép, liên kết, loại quan hệ, thẩm quyền đồng ý, xác minh, sửa, thu hồi, kết thúc quan hệ, xem lịch sử thay đổi | Nhiều–nhiều trẻ ↔ người giám hộ; quan hệ chưa xác minh không cấp quyền truy cập; tái dùng API/component có sẵn, không tạo luồng trùng | Spec FR-011a; tasks T197 |
| ✅ **D-42** | Feature 003 — **thư viện chung do vai trò nền tảng quản lý** (2026-12-08). Founder chỉ định chuyên gia (có thể từ 7 chi nhánh) làm biên soạn / kiểm định / quản lý thư viện hệ thống; luôn kiểm định độc lập | Nội dung riêng của trung tâm không tự động lên thư viện chung; tách nội dung sản phẩm khỏi dữ liệu tenant | Spec 003 FR-031, ma trận quyền, Assumptions |
| ✅ **D-43** | Feature 003 — **mức bằng chứng D không vào nguồn của AI** (2026-12-08). AI (004/010) chỉ dùng nội dung đã công bố mức A–C | Mức D vẫn hiện cho người dùng của trung tâm, nhãn "kinh nghiệm nội bộ" | Spec 003 FR-058, FR-063 |
| ✅ **D-44** | Feature 003 — **hành vi thách thức trong R1: chỉ kỹ năng thay thế** (2026-12-08). Có mục tiêu kỹ năng tích cực (xin nghỉ, xin giúp bằng phương thức của trẻ) | Bắt buộc kiểm định viên hành vi; không có quy trình giảm hành vi (đánh giá chức năng, dập tắt) | Spec 003 FR-031, Out of Scope |
| ✅ **D-45** | Feature 003 — **cảm giác, vận động miệng, ăn uống trong R1: điều chỉnh môi trường** (2026-12-08). Hướng dẫn điều chỉnh môi trường, mục tiêu trẻ tự yêu cầu điều chỉnh, đánh dấu "cần chuyên gia chuyên ngành" | Không có quy trình can thiệp chuyên sâu | Spec 003 FR-008, FR-015, Out of Scope |
| ✅ **D-24 (bổ sung)** | Thay thế tài khoản đặc quyền (2026-12-02): không mất audit; không tự động chuyển quyền; cấp quyền mới phải xác minh và phê duyệt; thu hồi toàn bộ session cũ; giữ liên kết lịch sử; không ai tự chiếm quyền sở hữu tổ chức. Tổ chức chỉ có 1 Chủ TT mất toàn bộ phương thức: không có cơ chế chuyển quyền thiếu kiểm soát | — | Spec FR-013c(b) |

8 nguyên tắc bổ sung của founder đã được đưa vào **Hiến chương v1.1.0** (founder đồng ý định hướng 2026-12-02; bản nháp 1.2.0 thêm yêu cầu ngày 2026-12-02): Privacy by Design, Tenant
isolation mọi kênh, AI human-in-the-loop, AI cost control, No vendor lock-in, Data export, Audit log,
Usability first.


### Kết quả đánh giá C3 theo điều kiện của founder (D-24)

- **Vấn đề không tránh được:** ở giai đoạn này founder vừa là QT SaaS vừa có quyền hạ tầng (DB, log, hệ thống gửi email). Mọi cơ chế chia mã hay "hai người" đều có thể bị người có quyền hạ tầng vượt qua. Kiểm soát hai người **không thật sự độc lập** khi chưa có ít nhất 2 người vận hành tách biệt quyền hạ tầng.
- **Chi phí vận hành:** gặp trực tiếp giữa nhiều tổ chức và gửi thư bảo đảm đều tốn thời gian, khó làm đúng quy trình ở quy mô startup.
- **Quyết định thực hiện:** C3 **chưa kích hoạt** trong pilot (cờ `recovery_c3` tắt, không có code luồng C3 trong 001). Thay vào đó là **phòng ngừa**:
  - Tài khoản đặc quyền và tài khoản thuộc nhiều tổ chức phải duy trì ≥ 2 phương thức khôi phục: mã khôi phục, cộng email đã xác minh hoặc thiết bị xác thực thứ hai.
  - Khuyến nghị và cảnh báo khi tổ chức chỉ có 1 Chủ TT (D-24a ✅); không bắt buộc với trung tâm nhỏ.
  - Nếu tài khoản thuộc loại C3 vẫn mất toàn bộ phương thức: **không khôi phục danh tính cũ**. Người có thẩm quyền trong tổ chức vô hiệu hóa tư cách thành viên cũ và cấp tài khoản mới (Chủ TT còn lại chuyển quyền sở hữu). Lịch sử và audit của tài khoản cũ được giữ.
- **Điều kiện để kích hoạt C3 sau này:** ≥ 2 người vận hành có quyền hạ tầng tách biệt; nhật ký kiểm toán được neo ra ngoài tầm kiểm soát của một người; quy trình có chi phí chấp nhận được; rà soát bảo mật độc lập.

---

## Phần A2 — Quyết định đang chờ duyệt (Pending)

### Bảng tổng hợp

| Mã | Nội dung | Phương án đề xuất | Feature bị ảnh hưởng | Phải duyệt trước khi | Chặn implementation 001? |
|---|---|---|---|---|---|
| D-30 | Nhà cung cấp email giao dịch (lời mời, khôi phục, thông báo bảo mật) | Chọn theo bảng đánh giá D-05 (dòng 5); dev/test dùng Mailpit | 001 | Trước khi triển khai staging công khai | Không |
| D-19 | Giám sát lỗi | Adapter nội bộ (`ops_error_events`) trước; dịch vụ ngoài khi pháp lý cho phép | 001 | Trước pilot | Không |
| D-13b | Con số phân bổ ngân sách | Theo `docs/business/budget-allocation.md`; chờ chi phí AI coding thực tế | Toàn dự án | Khi founder cung cấp chi phí | Không |
| D-14 | Thời gian founder | Toàn thời gian / bán thời gian | Lộ trình | Khi lập kế hoạch release | Không |
| D-06 | QT SaaS đọc dữ liệu để hỗ trợ (có thời hạn) | Chủ TT cấp quyền ≤ 72 giờ, có audit (013) | 013 | Trước spec 013 | Không (001 khóa mặc định) |
| D-07 | Lịch học tối thiểu trong R1 | Lịch lặp tối thiểu ở 005 | 005, 011 | Trước spec 005 | Không |
| D-09 | Người biên soạn/kiểm định thư viện | Chuyên gia chi nhánh + 1 người kiểm định | 003 | Trước spec 003 (nên bắt đầu sớm) | Không |
| D-10 | Kênh thông báo ngoài (Zalo/SMS) | Trong ứng dụng + email ở R3; Zalo/SMS ở R5 | 009, 011 | Trước spec 009 | Không |
| D-12 | Quy trình sự việc an toàn khẩn cấp | Ghi nhận + thông báo trong ứng dụng; con người xử lý | 005 | Trước spec 005 | Không |
| D-18 | Thang mức hỗ trợ dùng chung | Thang 5 mức, cấu hình được | 004, 005 | Trước spec 004 | Không |

Chi tiết phương án, chi phí, rủi ro của các mục cũ giữ nguyên ở các mục dưới đây.

### ⏳ D-06 · Quyền của Quản trị viên SaaS với dữ liệu trẻ

- **Nội dung:** spec 001 đã khóa mặc định: QT SaaS không đọc được dữ liệu trẻ. Câu hỏi còn lại là cơ chế hỗ trợ kỹ thuật.
- **Phương án:** (A) Chủ trung tâm cấp quyền hỗ trợ **có thời hạn** (≤ 72 giờ), có audit, thu hồi được (làm ở 013/R5); trước đó hỗ trợ qua chia sẻ màn hình — *đề xuất*. (B) Không bao giờ có quyền, chỉ chia sẻ màn hình. (C) Quyền đọc dữ liệu đã ẩn danh.
- **Ưu/nhược:** A cân bằng giữa hỗ trợ và quyền riêng tư nhưng cần xây cơ chế cấp quyền. B an toàn nhất nhưng khó xử lý lỗi dữ liệu. C phức tạp, ẩn danh dễ sót.
- **Chi phí:** A ~1 tuần công ở R5. B: 0. C: 2–3 tuần.
- **Rủi ro:** A cần audit chặt để tránh lạm dụng. B làm chậm hỗ trợ khi có nhiều khách hàng.

### ⏳ D-07 · Lịch học trong Release 1

- **Nội dung:** màn hình "Hôm nay" của giáo viên cần lịch, nhưng lịch đầy đủ (FR-091) thuộc Commercial V1.
- **Phương án:** (A) Lịch buổi cá nhân lặp lại **tối thiểu** ở 005, mở rộng ở 011 mà không viết lại — *đề xuất*. (B) Làm FR-091 đầy đủ ở R1. (C) Nhập tay từng buổi, không có lịch lặp.
- **Ưu/nhược:** A đủ cho "Hôm nay", R1 không bị dài thêm. B đầy đủ nhưng R1 dài thêm 3–4 tuần. C tạo gánh nặng nhập liệu (trái Hiến chương V).
- **Chi phí:** A ~1 tuần công. B ~4–5 tuần. C ~0,5 tuần.
- **Rủi ro:** A phải thiết kế mô hình dữ liệu lịch đủ mở để 011 mở rộng. Rủi ro này được kiểm tra trong plan 005.

### ⏳ D-09 · Người biên soạn và kiểm định nội dung thư viện

- **Nội dung:** IEP ở R1 dùng thư viện mục tiêu/hoạt động; thư viện trống thì R1 không dùng được.
- **Phương án:** (A) Chuyên gia các chi nhánh biên soạn độc lập từ nguồn công khai (WHO, NICE, CDC, NCAEP/AFIRM…), có 1 người kiểm định được chỉ định — *đề xuất*. (B) Thuê chuyên gia bên ngoài. (C) Mua bản quyền bộ chương trình thương mại.
- **Ưu/nhược:** A rẻ và phù hợp thực tế Việt Nam nhưng tốn thời gian của chuyên gia. B nhanh hơn nhưng tốn tiền. C có chất lượng sẵn nhưng chi phí cao, ràng buộc bản quyền, khó tùy biến.
- **Chi phí:** A: 0 tiền mặt, ~40–80 giờ chuyên gia cho bộ khởi tạo (~100–150 mục tiêu). B: ước 10–30 triệu, vượt ngân sách hiện tại. C: chưa có báo giá.
- **Rủi ro:** chất lượng chuyên môn và tiến độ. **Cần founder chỉ định người và thời gian.**

### ⏳ D-10 · Kênh thông báo ngoài

- **Phương án:** (A) R1: chỉ thông báo trong ứng dụng. R3: thêm Web Push + email giao dịch không chứa dữ liệu trẻ. R5: Zalo OA/ZNS, SMS sau khi có pháp nhân và đồng ý — *đề xuất*. (B) Zalo ngay từ R3.
- **Ưu/nhược:** A ít rủi ro dữ liệu, chi phí thấp, nhưng phụ huynh phải mở ứng dụng. B tiếp cận phụ huynh tốt hơn (Zalo phổ biến) nhưng cần pháp nhân, xét duyệt mẫu tin, đồng ý, và tốn phí mỗi tin.
- **Chi phí:** A ~0. B có phí mỗi tin nhắn (chưa có báo giá) + ~1–2 tuần tích hợp.
- **Rủi ro:** A có thể làm KPI "50% phụ huynh mở báo cáo" khó đạt. Đo ở pilot rồi quyết định.

### ⏳ D-12 · Quy trình sự việc an toàn khẩn cấp

- **Phương án:** (A) Phần mềm chỉ ghi nhận + thông báo trong ứng dụng cho chuyên gia và quản lý chi nhánh; xử lý theo quy trình hiện có của trung tâm — *đề xuất*. (B) Thêm quy trình xử lý nhiều bước trong phần mềm.
- **Ưu/nhược:** A đơn giản, không thay thế trách nhiệm con người, nhưng phụ thuộc người nhận mở ứng dụng. B theo dõi được nhưng phức tạp và dễ tạo cảm giác "phần mềm lo rồi".
- **Chi phí:** A ~3–4 ngày công (trong 005). B ~2 tuần.
- **Rủi ro:** thông báo trong ứng dụng có thể bị trễ. **Cần trung tâm cung cấp quy trình và danh sách người nhận.** Sự việc khẩn cấp vẫn phải gọi điện trực tiếp theo quy trình trung tâm.

### ⏳ D-13b · Con số phân bổ ngân sách

- **Founder 2026-12-02:** giữ Pending cho tới khi founder cung cấp chi phí thực tế của các gói AI coding đang dùng.

- **Nội dung:** bảng tại `docs/business/budget-allocation.md`: công cụ 20 tr · API AI 8 tr · hạ tầng 30 tr · thuê ngoài (pháp lý + bảo mật) 22 tr · thiết bị 4 tr · dự phòng 16 tr. Giải ngân 3 đợt gắn cổng kết quả.
- **Cần founder:** xác nhận gói công cụ AI coding đang dùng và chi phí thực, duyệt trần từng nhóm.
- **Rủi ro:** nếu chi phí công cụ thực tế > 1,7 triệu/tháng thì phải giảm hạng mục khác hoặc dùng dự phòng.

### ⏳ D-14 · Thời gian founder

- **Phương án:** (A) Toàn thời gian: R0–R3 khoảng 5–6 tháng. (B) Bán thời gian (~20 giờ/tuần): khoảng 10–12 tháng.
- **Ảnh hưởng:** chi phí hạ tầng và công cụ tăng theo thời gian. Ở phương án B cần kéo dài đợt giải ngân.

### ⏳ D-18 · Thang mức hỗ trợ dùng chung

- **Phương án:** (A) Thang 5 mức: Độc lập · Gợi ý lời nói · Gợi ý cử chỉ/hình ảnh · Làm mẫu · Hỗ trợ thể chất, cấu hình được theo tổ chức — *đề xuất*. (B) Mỗi trung tâm tự định nghĩa từ đầu.
- **Ưu/nhược:** A thống nhất dữ liệu, so sánh được tiến bộ, UX nhanh. B linh hoạt nhưng khó báo cáo và khó dùng cho AI.
- **Rủi ro:** thuật ngữ phải được chuyên gia xác nhận (đề xuất giáo dục). Chốt trước plan 004.

### ⏳ D-19 · Giám sát lỗi

- **Phương án:** (A) Dịch vụ giám sát lỗi có gói miễn phí + **bắt buộc lọc PII** — nhanh, ~0 đ. (B) Tự host công cụ mã nguồn mở tại VN: dữ liệu ở trong nước, tốn ~0,3–0,5 triệu/tháng tài nguyên + công vận hành. (C) Chỉ dùng log trên server.
- **Gợi ý:** A cho dev/staging ngay. Production theo kết luận pháp lý (dòng 6 bảng đánh giá D-05).
- **Rủi ro:** A có thể là chuyển dữ liệu kỹ thuật ra nước ngoài (đã giảm thiểu). C phát hiện lỗi chậm.

## Phần B — Câu hỏi nghiệp vụ & chuyên môn còn mở

Không chặn R0. Cần trả lời trong giai đoạn phỏng vấn 7 chi nhánh (NB-01), trước khi chạy
`/speckit-specify` cho feature tương ứng.

| Mã | Câu hỏi | Ảnh hưởng tới |
|---|---|---|
| Q-01 | Mỗi chi nhánh có bao nhiêu trẻ, giáo viên, chuyên gia? Một giáo viên dạy bao nhiêu buổi/ngày? | Ước tính chi phí, hiệu năng, giá |
| Q-02 | Hiện ghi nhật ký buổi học bằng gì (giấy, Excel, Zalo, Google Sheets)? Có mẫu biểu không? Xin bản mẫu (đã xóa thông tin trẻ) | 005, import 002 |
| Q-03 | Buổi học cá nhân và nhóm chiếm tỷ lệ bao nhiêu? Buổi nhóm ghi nhận cho từng trẻ thế nào? | 005, 011 |
| Q-04 | Ai là "chuyên gia có thẩm quyền" duyệt IEP? Có yêu cầu bằng cấp/chứng chỉ? Một người vừa soạn vừa duyệt được không? | 004 (phân tách người soạn/người duyệt) |
| Q-05 | Chu kỳ IEP và đánh giá lại hiện tại (3 tháng? 6 tháng?) | 004 |
| Q-06 | Hiện dùng công cụ đánh giá đầu vào nào? Có bản quyền không? | 004, rủi ro bản quyền |
| Q-07 | Báo cáo cho phụ huynh hiện gửi bao lâu một lần, qua kênh nào? | 008, 009 |
| Q-08 | Phụ huynh dùng điện thoại gì, có email không, có quen dùng ứng dụng web không? | D-11, 009 |
| Q-09 | Trung tâm hiện có quy trình xin đồng ý xử lý dữ liệu/ghi âm không? | 002, 006 |
| Q-10 | Có giáo viên/chuyên gia làm việc cho nhiều tổ chức độc lập không? (thiết kế cho phép, giao diện chuyển tổ chức) | 001 |
| Q-11 | 7 chi nhánh thuộc **một** tổ chức hay nhiều tổ chức/pháp nhân? | 001, dữ liệu pilot |
| Q-12 | Quy định nội bộ về thời gian lưu hồ sơ trẻ sau khi nghỉ học? | 014 |
| Q-13 | Có cần ghi âm buổi học/lưu audio không, hay chỉ ghi chú sau buổi? Audio lưu bao lâu? | 006, chi phí lưu trữ, quyền riêng tư |
| Q-14 | Giáo viên có dùng điện thoại cá nhân trong lớp không? Có quy định cấm không? | 005, 006, chính sách thiết bị |
