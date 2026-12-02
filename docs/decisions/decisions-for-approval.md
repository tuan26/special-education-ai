# Quyết định của Founder — Đã duyệt & Đang chờ (Pending)

**Cập nhật:** 2026-12-02 (sau phản hồi lần 2 của founder)
Quy ước trạng thái: ✅ **Đã duyệt** · ⏳ **Pending** (chưa được duyệt, không được coi là quyết định).
Cách trả lời nhanh: "D-02: đồng ý; D-07: phương án B; …".

Chỉ liệt kê các quyết định thuộc nhóm founder cần duyệt (mục 17 Master Requirements): phạm vi, kiến
trúc, bảo mật và quyền riêng tư, đề xuất giáo dục, tích hợp bên ngoài, ngân sách, production.

---

## Phần A1 — Quyết định đã duyệt (2026-12-01 và 2026-12-02)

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

8 nguyên tắc bổ sung của founder đã được đưa vào **Hiến chương v1.1.0** (founder đồng ý định hướng 2026-12-02; bản nháp 1.2.0 thêm yêu cầu ngày 2026-12-02): Privacy by Design, Tenant
isolation mọi kênh, AI human-in-the-loop, AI cost control, No vendor lock-in, Data export, Audit log,
Usability first.

---

## Phần A2 — Quyết định đang chờ duyệt (Pending)

### ⏳ D-02 · Thêm feature 014-privacy-data-rights (Release 3)

- **Nội dung:** feature riêng cho rút đồng ý, yêu cầu truy cập/xuất/xóa dữ liệu, chính sách lưu trữ, hồ sơ bên xử lý dữ liệu. Phần lõi (ghi nhận đồng ý, chặn xử lý khi chưa đồng ý) vẫn ở 002 (R1).
- **Phương án:** (A) Feature 014 riêng ở R3 — *đề xuất*. (B) Gộp toàn bộ vào 002 (R1). (C) Để sau R5.
- **Ưu/nhược:** A tách rõ, R1 gọn, nhưng giai đoạn R1–R2 xử lý yêu cầu xuất/xóa thủ công theo runbook. B đầy đủ sớm, nhưng 002 dài thêm ~2 tuần. C rủi ro pháp lý khi pilot có phụ huynh.
- **Chi phí:** A ~3 tuần công ở R3. B dời ~2 tuần sang R1. Không phát sinh chi phí tiền mặt.
- **Rủi ro:** luật sư (NB-03) có thể yêu cầu chức năng tự phục vụ sớm hơn, khi đó chuyển sang B.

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

### ⏳ D-22 · Quy trình Git và bảo vệ nhánh

- **Nội dung:** bảo vệ nhánh `main`, mọi thay đổi qua PR có CI xanh, feature branch theo tên spec.
- **Cần founder:** bật branch protection trên GitHub (cài đặt repository). Tác vụ này không làm được từ phiên này nếu thiếu quyền admin.
- **Chi phí:** 0. **Rủi ro nếu không làm:** code chưa test có thể vào nhánh chính.

### ⏳ D-23 · Phê chuẩn Hiến chương (v1.2.0)

- **Founder 2026-12-02:** đồng ý định hướng v1.1.0 (13 nguyên tắc), yêu cầu rà soát lần cuối trước khi Approved.
- **Kết quả rà soát:** `docs/decisions/constitution-final-review.md`. Còn 3 điểm mâu thuẫn: M-1 (dữ liệu ẩn danh, chính là D-25), M-2 (thứ tự ưu tiên so với nguyên tắc bảo mật), M-3 (hành vi khi vượt quota). Có 7 điểm chưa kiểm chứng được (K-1 → K-7), không chặn việc phê chuẩn.
- **Cần founder:** quyết định M-1 → M-3, rồi phê chuẩn v1.2.0.

### ⏳ D-17c · Mô hình phiên đăng nhập (thay thế D-17b)

- **Bối cảnh:** founder chưa đồng ý áp 7 ngày cho Hành chính/Kế toán khi chưa phân biệt loại phiên. Founder yêu cầu đề xuất riêng 7 tham số.
- **Đề xuất — phương án A (khuyến nghị):** phiên phía máy chủ (server-side), token opaque, kiểm tra ở mọi request. Ánh xạ theo thuật ngữ founder:

  | Tham số | Đề xuất |
  |---|---|
  | Access token lifetime | Token phiên **xoay vòng mỗi 15 phút** khi có hoạt động. Token cũ còn hiệu lực 60 giây để tránh lỗi mạng, sau đó vô hiệu. Dùng lại token cũ quá hạn → coi là đánh cắp, thu hồi cả phiên |
  | Refresh token lifetime | Không tách riêng. Khả năng "làm mới" phiên kéo dài tối đa bằng **idle timeout**, và không vượt **absolute timeout** |
  | Idle timeout / Absolute timeout | Theo bảng bên dưới |
  | Remember me | Chỉ trên **thiết bị cá nhân**, khi người dùng chủ động chọn "Đây là thiết bị cá nhân của tôi". Chỉ cho Giáo viên, Chuyên gia, Phụ huynh. Tổ chức có thể tắt |
  | Session revocation | Có hiệu lực ngay ở request kế tiếp. Danh sách nguyên nhân thu hồi trong spec FR-017 |
  | Re-authentication | Thao tác nhạy cảm yêu cầu xác thực lại nếu lần xác thực gần nhất đã quá 15 phút. Vai trò bắt buộc MFA phải nhập cả mã MFA |

  | Vai trò | Phiên thường (idle / absolute) | Ghi nhớ thiết bị (idle / absolute) |
  |---|---|---|
  | Giáo viên, Chuyên gia | 12 giờ / 24 giờ | 7 ngày / 30 ngày *(đúng mức tối đa D-17)* |
  | Phụ huynh | 24 giờ / 7 ngày | 14 ngày / 30 ngày *(đúng mức tối đa D-17)* |
  | Hành chính/Kế toán | 12 giờ / 24 giờ | Không cho phép |
  | Chủ TT, Quản lý chi nhánh | 12 giờ / 24 giờ *(D-17: tối đa 12 giờ)* | Không cho phép |
  | Quản trị viên SaaS | 1 giờ / 12 giờ | Không cho phép |

  Người giữ nhiều vai trò trong tổ chức đang chọn áp mức **chặt nhất**. Chỉ được "ghi nhớ thiết bị" khi mọi vai trò của người đó trong tổ chức đều cho phép.
- **Phương án B:** JWT access token 10–15 phút + refresh token xoay vòng lưu DB. Thu hồi không tức thì (phải chờ access token hết hạn), phức tạp hơn. Chỉ phù hợp khi có ứng dụng di động gốc (native) trong tương lai.
- **Ưu/nhược của A:**
  - Ưu: thu hồi tức thì, phát hiện token bị đánh cắp, giáo viên mở ứng dụng hằng ngày trên điện thoại cá nhân không phải đăng nhập lại trong 7 ngày.
  - Nhược: mỗi request tra DB một lần (chấp nhận được ở quy mô pilot).
- **Chi phí:** không phát sinh.
- **Rủi ro:** điện thoại cá nhân bị mất khi đang "ghi nhớ". Giảm thiểu bằng thu hồi từ xa, cảnh báo thiết bị mới, trần 30 ngày.

### ⏳ D-24 · Thiết kế khôi phục tài khoản

- **Mục tiêu (founder 2026-12-02):** QT SaaS **không** là điểm phụ thuộc duy nhất. Quản trị viên tổ chức không được tự ý đặt lại thông tin xác thực toàn cục của tài khoản thuộc nhiều tổ chức.
- **Đề xuất 3 cấp:**

  | Cấp | Tình huống | Cách khôi phục | Ai tham gia |
  |---|---|---|---|
  | **C1 — Tự phục vụ** | Quên mật khẩu; mất thiết bị MFA | Liên kết đặt lại qua email đã xác minh. **Mã khôi phục tài khoản** (in khi kích hoạt) cho tài khoản tên đăng nhập. Mã khôi phục MFA | Chỉ người dùng |
  | **C2 — Tổ chức hỗ trợ** | Tài khoản **chỉ thuộc 1 tổ chức**, mất mọi phương thức tự phục vụ | Người có thẩm quyền (FR-010a) xác minh danh tính trực tiếp tại trung tâm theo quy trình, rồi cấp mã đặt lại một lần | 1 quản trị viên của tổ chức |
  | **C3 — Xác minh hai bên** | Tài khoản **thuộc nhiều tổ chức**, hoặc là Chủ TT duy nhất, mất mọi phương thức | Hai người khác nhau **gặp trực tiếp** người dùng (không chấp nhận gọi video). Người xác minh: Chủ TT, QL CN, hoặc **người xác minh dự phòng** do Chủ TT chỉ định trước. Tài khoản nhiều tổ chức: hai người ở hai tổ chức khác nhau. Chủ TT duy nhất: người dự phòng/QL CN + QT SaaS. **Mã đặt lại chia đôi**, mỗi người xác minh chỉ nhận một nửa, nên không ai, kể cả QT SaaS, chiếm được tài khoản. Thời gian chờ 24 giờ (72 giờ nếu tổ chức không có ai đủ điều kiện), thông báo mọi kênh; người dùng hủy được | 2 người xác minh + mã chia đôi + thời gian chờ |

- **Áp dụng cho mọi cấp:** thu hồi mọi phiên sau khi đặt lại mật khẩu/MFA; ghi audit; thông báo bảo mật cho chủ tài khoản (trong ứng dụng + email nếu có).
- **Sửa sau rà soát bảo mật 2026-12-02:** bản đầu tiên trao mã C3 cho người xác minh thứ hai. Với Chủ TT duy nhất, người đó là QT SaaS, nên QT SaaS có thể chiếm tài khoản và đọc dữ liệu (trái FR-025). Bản hiện tại chia đôi mã và bỏ xác minh qua video.
- **Rủi ro còn lại:** tổ chức chỉ có duy nhất Chủ TT, không có nhân sự nào khác. Khi đó QT SaaS là người xác minh duy nhất. QT SaaS chỉ nhận nửa thứ nhất; nửa thứ hai **không bao giờ** hiển thị cho QT SaaS, mà gửi qua kênh còn đăng ký hoặc thư bảo đảm tới địa chỉ đăng ký của pháp nhân tổ chức; thời gian chờ 72 giờ (sửa sau `/speckit-analyze`, phát hiện S1). Giảm thiểu bằng việc bắt buộc nhắc chỉ định người xác minh dự phòng khi onboarding.
- **Phòng ngừa:**
  - Khuyến nghị mỗi tổ chức có ≥ 2 Chủ TT, và nhắc chỉ định ≥ 1 người xác minh dự phòng có MFA.
  - Tài khoản tên đăng nhập khi tham gia tổ chức thứ hai phải có email đã xác minh **hoặc** xác nhận còn giữ mã khôi phục.
- **Ưu/nhược:**
  - Ưu: QT SaaS chỉ tham gia trong trường hợp hiếm. Không quản trị viên đơn lẻ nào chiếm được tài khoản thuộc nhiều tổ chức.
  - Nhược: C3 chậm (≥ 24 giờ) và cần phối hợp giữa các tổ chức.
- **Chi phí:** ~1 tuần công trong 001.
- **Rủi ro:** quy trình xác minh danh tính trực tiếp là thủ tục con người, cần trung tâm thực hiện đúng. Mẫu biên bản xác minh cần luật sư xem (dữ liệu giấy tờ tùy thân).

### ⏳ D-25 · Dữ liệu thật đã ẩn danh trước cổng FR-116 (mâu thuẫn M-1)

- **Phương án:**
  - (A) Không dùng dữ liệu thật dưới bất kỳ hình thức nào trước cổng, chỉ dùng dữ liệu giả lập — *an toàn nhất*.
  - (B) Cho phép dữ liệu ẩn danh, với điều kiện: phương pháp ẩn danh được NB-03 chấp thuận bằng văn bản; chỉ dùng ở staging có kiểm soát ngang production; không bao giờ ở local/CI — *khuyến nghị nếu cần dữ liệu thực tế cho UX*.
- **Rủi ro của B:** dữ liệu trẻ có thể bị nhận diện lại (re-identification), đặc biệt với trung tâm nhỏ.


### ⏳ D-29 · Dùng giọng người lớn tình nguyện cho thực nghiệm E1

- **Bối cảnh:** D-26 chỉ cho phép dữ liệu giả lập. Bộ ghi âm D3 (người lớn đọc kịch bản giả lập) có nội dung giả lập, nhưng **giọng nói là dữ liệu cá nhân thật**. Gửi D3 tới nhà cung cấp STT bên ngoài có thể là chuyển dữ liệu ra nước ngoài.
- **Phương án:**
  - (A) Chỉ dùng D3 với STT tự host (E1-c); dữ liệu không rời hạ tầng dự án.
  - (B) Cho phép gửi D3 tới nhà cung cấp trong nước và quốc tế, với điều kiện: người đọc ký đồng ý có nêu rõ việc gửi ra bên ngoài; NB-03 xem mẫu đồng ý; dùng chế độ không lưu dữ liệu của nhà cung cấp nếu có.
  - (C) Chỉ dùng giọng tổng hợp (TTS): không có dữ liệu cá nhân, nhưng kết quả không đại diện cho thực tế.
- **Khuyến nghị:** A ngay; B sau khi có mẫu đồng ý được NB-03 xem.
- **Chi phí:** không đổi (nằm trong 800.000 đ của D-26).

---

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
