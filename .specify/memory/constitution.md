<!--
Sync Impact Report
- Version: 1.1.0 → 1.2.0 (MINOR, 2026-12-02; bổ sung M-1/M-2/M-3 theo phản hồi founder lần 3): mở rộng VI (11 kênh tách biệt tenant, cấm
  BYPASSRLS, FORCE RLS, tác vụ nền không mặc định dùng role đặc quyền), làm rõ X (hành vi khi vượt
  quota, mục tiêu chi phí AI dài hạn), thêm mục "Định hướng và thứ tự ưu tiên sản phẩm".
  Báo cáo rà soát cuối: docs/decisions/constitution-final-review.md
- Trước đó: 1.0.0 → 1.1.0 (MINOR: thêm nguyên tắc XIII, mở rộng II, III, V, VI, IX, X theo 8 nguyên tắc
  bổ sung của founder ngày 2026-12-01)
- Principles modified: II (privacy by design từ kiến trúc), III (phạm vi duyệt của con người),
  V (ghi nhận nhanh trên điện thoại), VI (mọi kênh: API, truy vấn, tệp, log, tác vụ nền),
  IX (phạm vi audit), X (quota AI theo trung tâm, chi phí theo tác vụ, chống khóa nhà cung cấp)
- Added: XIII. Khả năng xuất dữ liệu (Data Portability)
- Templates: plan-template "Constitution Check" đọc file này lúc chạy — không cần sửa template
- Ratified 2026-12-02 (v1.2.0).
-->
# Special Education AI SaaS — Hiến chương dự án (Constitution)

Hiến chương này là bộ nguyên tắc **bắt buộc** cho mọi specification, kế hoạch, task, mã nguồn,
database, API, test và tài liệu của dự án. Khi có mâu thuẫn, Hiến chương được ưu tiên hơn mọi
tài liệu khác (trừ yêu cầu pháp luật). Nguồn gốc: Master Requirements v2.0
(`docs/product/master-requirements-v2.0.md`), mục 2 và 8.2.

Quy ước từ khóa: **PHẢI** = bắt buộc, không ngoại lệ; **NÊN** = mặc định, chỉ bỏ qua khi có lý do
được ghi lại; **KHÔNG ĐƯỢC** = cấm.

## Core Principles

### I. An toàn của trẻ (Child Safety First)

- Mọi tính năng PHẢI lấy trẻ làm trung tâm: chương trình dựa trên năng lực, nhu cầu hỗ trợ, sở
  thích, điểm mạnh — KHÔNG ĐƯỢC chỉ dựa trên chẩn đoán.
- Phần mềm KHÔNG ĐƯỢC chẩn đoán, KHÔNG ĐƯỢC đưa ra kết luận y khoa, KHÔNG ĐƯỢC cam kết chữa khỏi
  hoặc dự đoán chắc chắn khả năng phát triển của trẻ.
- Kết quả chẩn đoán chỉ được ghi nhận từ hồ sơ do người giám hộ cung cấp và chỉ được cập nhật khi
  có hồ sơ đánh giá mới đã được xác minh.
- Vấn đề an toàn khẩn cấp PHẢI có quy trình thông báo và xử lý bởi con người; cảnh báo hệ thống
  không phải kết luận chẩn đoán.

*Lý do:* người dùng cuối là trẻ em dễ tổn thương; sai sót chuyên môn có hậu quả thật.

### II. Bảo mật và quyền riêng tư ngay từ thiết kế (Security & Privacy by Design)

- Bảo vệ dữ liệu trẻ em PHẢI là thuộc tính của **kiến trúc** (mô hình dữ liệu, ranh giới module,
  luồng dữ liệu, hạ tầng), được thiết kế trong plan trước khi viết code — KHÔNG ĐƯỢC bổ sung sau.
  Mỗi plan PHẢI có mục đánh giá dữ liệu cá nhân: dữ liệu nào, mục đích, ai truy cập, lưu ở đâu,
  bao lâu, có rời hệ thống không.
- Dữ liệu trẻ em được coi là **dữ liệu nhạy cảm** ở mọi tầng: lưu trữ, truyền tải, log, backup,
  export, môi trường phát triển.
- Kiểm tra quyền PHẢI thực hiện ở backend cho mọi truy vấn/thao tác; kiểm tra ở giao diện chỉ để
  hỗ trợ trải nghiệm. Áp dụng nguyên tắc quyền tối thiểu (least privilege).
- Chỉ thu thập dữ liệu cần thiết cho mục đích đã khai báo; mục đích xử lý và sự đồng ý của người
  giám hộ PHẢI được ghi nhận trước khi xử lý dữ liệu trẻ thật.
- KHÔNG ĐƯỢC đưa dữ liệu nhạy cảm vào URL, log không được bảo vệ, thông báo lỗi, analytics, hoặc
  môi trường phát triển/test. KHÔNG ĐƯỢC dùng dữ liệu trẻ thật trong phát triển và test.
- **Phân loại dữ liệu (D-25):**
  - **Giả lập (synthetic):** tạo ra, không bắt nguồn từ người thật.
  - **Ẩn danh (anonymized):** không thể nhận diện lại người thật bằng bất kỳ cách hợp lý nào, kể cả khi kết hợp dữ liệu khác.
  - **Bí danh hóa (pseudonymized):** đã thay định danh (ví dụ thay tên bằng ID) nhưng vẫn có thể nhận diện lại. **Vẫn là dữ liệu cá nhân.**
  - **Dữ liệu cá nhân:** mọi dữ liệu gắn với người xác định hoặc xác định được.
  - Thay tên bằng ID **không** phải ẩn danh. Trước cổng pháp lý (FR-116), chỉ được dùng dữ liệu giả lập, hoặc dữ liệu đã được đánh giá pháp lý (NB-03) xác nhận đủ điều kiện ẩn danh.
  - **Phạm vi:** quy định không dùng giọng nói, hình ảnh và hồ sơ thật của trẻ áp dụng cho môi trường phát triển, kiểm thử, benchmark và mọi hoạt động **chưa vượt qua cổng G3** (trước pilot dữ liệu thật). Đây **không** phải lệnh cấm vĩnh viễn đối với các chức năng giáo dục hợp pháp trong production. Việc dùng dữ liệu thật trong production PHẢI được đánh giá riêng về mục đích, pháp lý, sự đồng ý, bảo mật và tính cần thiết.
- KHÔNG ĐƯỢC gửi dữ liệu nhạy cảm tới nhà cung cấp bên ngoài (AI, SMS, email, analytics…) khi
  chưa đáp ứng điều kiện pháp lý, hợp đồng xử lý dữ liệu và cấu hình giảm thiểu dữ liệu.
- Trước khi sử dụng dữ liệu thật của trẻ, PHẢI có đánh giá độc lập về bảo mật, quyền riêng tư,
  pháp luật và an toàn chuyên môn (FR-116).

### III. Con người phê duyệt (Human in Control of AI)

- AI chỉ tạo **bản nháp** và **đề xuất**. AI KHÔNG ĐƯỢC tự phê duyệt, tự công bố, tự thay đổi
  chương trình đã phê duyệt, hoặc tự ghi đè dữ liệu đã xác nhận.
- Dữ liệu AI trích xuất PHẢI được giáo viên xác nhận trước khi trở thành quan sát chính thức.
- Mục tiêu, kế hoạch (IEP), nội dung chuyên môn và báo cáo chuyên môn PHẢI được giáo viên/chuyên
  gia có thẩm quyền duyệt **trước khi áp dụng hoặc gửi phụ huynh**; không có đường nào để nội dung
  AI tới phụ huynh mà không qua bước duyệt của con người.
- Giao diện và dữ liệu PHẢI phân biệt rõ: bản nháp AI / đã xác nhận / đã phê duyệt / đã công bố,
  và phân biệt nguồn: giáo viên / phụ huynh / chuyên gia / AI suy luận.

### IV. Đề xuất dựa trên bằng chứng (Evidence-Based Recommendations)

- Mỗi nội dung chuyên môn PHẢI có: nguồn tham khảo, mức độ bằng chứng, điều kiện áp dụng, giới
  hạn sử dụng, phiên bản, người kiểm định.
- Chỉ nội dung ở trạng thái **Đã duyệt** mới được dùng làm nguồn chuyên môn chính thức cho AI.
- Mỗi đề xuất AI PHẢI kèm: dữ liệu căn cứ, khoảng thời gian, mục tiêu liên quan, nguồn đã kiểm
  định, giới hạn của đề xuất.
- KHÔNG ĐƯỢC sao chép công cụ đánh giá, chương trình thương mại, mã nguồn, giao diện hay tài liệu
  độc quyền (bao gồm của S-Edu, Luca Education, CentralReach) khi không có quyền sử dụng.

### V. Ưu tiên trải nghiệm giáo viên (Teacher Experience First)

- Thiết kế mobile-first; nút lớn; tối thiểu nhập bàn phím; hỗ trợ giọng nói và nhập nhanh.
- Giáo viên PHẢI ghi nhận được một buổi học thông thường nhanh chóng trên điện thoại (mục tiêu
  ≤ 2 phút thủ công, ~60 giây bằng giọng nói); mọi thay đổi làm tăng thời gian này phải được đo và
  có lý do.
- Usability first áp dụng cho **mọi vai trò**: phụ huynh dùng được không cần đào tạo và không cần
  email; chuyên gia và quản lý hoàn thành việc phê duyệt/quản trị với ít bước nhất; mọi màn hình có
  trạng thái tải, rỗng, lỗi rõ ràng.
- KHÔNG ĐƯỢC bắt nhập lại dữ liệu hệ thống đã có; PHẢI cho phép lưu nháp; PHẢI có đường thay thế
  khi mạng yếu hoặc AI lỗi (nhập thủ công luôn khả dụng).
- Mỗi tính năng mới PHẢI trả lời được: "Việc này giảm hay tăng công việc của giáo viên?". Tính
  năng làm tăng việc hành chính phải có lý do được founder phê duyệt.
- Dashboard quản lý KHÔNG ĐƯỢC dùng tiến bộ của trẻ làm căn cứ duy nhất để xếp hạng/xử phạt giáo viên.

### VI. Tách biệt dữ liệu tenant (Tenant Isolation — NON-NEGOTIABLE)

- Mọi bản ghi thuộc tổ chức PHẢI mang định danh tổ chức (tenant) và mọi truy vấn PHẢI bị giới
  hạn theo tenant ở tầng truy cập dữ liệu, kèm một lớp phòng thủ thứ hai tại database.
- Tách biệt áp dụng cho **mọi kênh**: (1) database, (2) API, (3) object storage, (4) tác vụ nền,
  (5) bộ nhớ đệm, (6) xử lý AI, (7) RAG/vector search nếu được dùng, (8) nhập/xuất dữ liệu,
  (9) thông báo, (10) log và nhật ký, (11) sao lưu/khôi phục. Mỗi feature dùng kênh nào PHẢI nêu
  cách tách biệt kênh đó trong plan.
- Row-Level Security là lớp bảo vệ **bắt buộc nhưng không phải lớp duy nhất**: kiểm tra quyền ở ứng
  dụng luôn chạy trước. Role ứng dụng KHÔNG ĐƯỢC có `BYPASSRLS` và KHÔNG ĐƯỢC là chủ sở hữu bảng; mọi
  bảng tenant PHẢI bật `FORCE ROW LEVEL SECURITY`. Role đặc quyền chỉ dùng cho migration.
- Tác vụ nền PHẢI mang ngữ cảnh tổ chức tường minh, đã được kiểm tra hợp lệ, và chạy bằng role ứng
  dụng dưới cùng lớp bảo vệ; KHÔNG ĐƯỢC mặc định dùng role đặc quyền.
- Ngữ cảnh tenant bị thiếu, sai hoặc giả mạo PHẢI bị từ chối (fail-closed) và PHẢI có test cho cả
  ba trường hợp.
- Phân quyền PHẢI hỗ trợ ba phạm vi: tổ chức → chi nhánh → từng trẻ.
- Quản trị viên SaaS KHÔNG mặc định có quyền đọc hồ sơ nhạy cảm của trẻ.
- Mỗi feature chạm vào dữ liệu tenant PHẢI có test truy cập chéo tenant và chéo chi nhánh.

### VII. Kiểm thử trước đối với luồng quan trọng (Test-First for Critical Flows)

- Luồng quan trọng PHẢI viết test trước khi triển khai: phân quyền/tenant, phê duyệt IEP, xác nhận
  dữ liệu AI, công bố báo cáo, sự đồng ý, chuyển chi nhánh, thanh toán.
- Mỗi feature PHẢI có unit test cho business logic, integration test cho API + database, và
  permission test. Luồng người dùng chính PHẢI có end-to-end test.
- KHÔNG ĐƯỢC tuyên bố test thành công nếu chưa thực sự chạy. Test do AI tạo không thay thế trách
  nhiệm rà soát của con người.

### VIII. Kiến trúc đơn giản (Simplicity)

- Modular Monolith; KHÔNG triển khai microservices, KHÔNG tự huấn luyện foundation model, KHÔNG
  thêm hạ tầng (cache, message broker, search engine…) khi chưa chứng minh được lợi ích bằng số liệu.
- Ranh giới module rõ ràng: module chỉ giao tiếp qua interface công khai; không truy cập trực tiếp
  bảng của module khác.
- Mọi thêm mới về độ phức tạp PHẢI được ghi lý do trong plan (mục Complexity Tracking).

### IX. Khả năng truy vết (Traceability)

- Mọi hành động quan trọng liên quan tới hồ sơ trẻ, đánh giá, kế hoạch (IEP), phê duyệt, công bố
  báo cáo, chuyển chi nhánh, phân quyền, truy cập và xuất dữ liệu nhạy cảm PHẢI có nhật ký kiểm
  toán append-only: ai, khi nào, làm gì, trên đối tượng nào, kết quả, lý do.
- Chương trình giáo dục và nội dung chuyên môn PHẢI có phiên bản; phiên bản đã phê duyệt là bất biến.
- Mọi requirement, task, test và commit NÊN tham chiếu mã yêu cầu (FR-xxx, feature NNN).

### X. Tối ưu chi phí (Cost Discipline)

- Tổng vốn ban đầu dưới 100 triệu đồng. Mỗi lựa chọn hạ tầng/dịch vụ trả phí PHẢI có ước tính chi
  phí hằng tháng; mọi dịch vụ mới có phí định kỳ cần founder phê duyệt.
- Chi phí AI PHẢI được đo theo **từng trung tâm và từng loại tác vụ** (usage record); mỗi trung
  tâm có **quota riêng**, cảnh báo khi sắp hết ngân sách (mặc định 80%). Khi hết quota, **chỉ** các
  tác vụ AI phát sinh chi phí bị giới hạn. Các chức năng nghiệp vụ không phụ thuộc AI PHẢI tiếp tục
  hoạt động bình thường, tối thiểu gồm: quản lý hồ sơ, nhập nhật ký thủ công, quản lý IEP, theo dõi
  tiến bộ, xem báo cáo đã công bố, xuất dữ liệu theo quyền (M-3).
- Mục tiêu chi phí AI dưới 10% doanh thu là **mục tiêu tối ưu dài hạn**, không phải điều kiện phát
  hành; KHÔNG ĐƯỢC đạt mục tiêu này bằng cách giảm độ chính xác hoặc bảo mật.
- Mỗi loại tác vụ AI (nhận dạng giọng nói, trích xuất, tạo báo cáo, đề xuất IEP, phân tích tiến bộ)
  PHẢI chọn được provider/model riêng dựa trên benchmark.
- Ưu tiên model chi phí thấp cho trích xuất/phân loại/tổng hợp; chỉ dùng model mạnh khi eval chứng
  minh cần thiết. KHÔNG ĐƯỢC giảm chi phí bằng cách hy sinh chất lượng chuyên môn hoặc bảo mật.
- Giả định chi phí (giá STT, giá model, số token) PHẢI được kiểm chứng bằng thử nghiệm thực tế trước
  khi dùng làm căn cứ ngân sách.
- **Không khóa nhà cung cấp (no vendor lock-in):** nghiệp vụ lõi KHÔNG ĐƯỢC phụ thuộc trực tiếp SDK
  của nhà cung cấp AI hay hạ tầng; mọi tích hợp đi qua interface/contract có phiên bản để đổi nhà
  cung cấp mà không sửa nghiệp vụ lõi.

### XI. Không tạo dữ liệu quan sát giả (No Fabricated Observations)

- AI KHÔNG ĐƯỢC tự tạo số liệu, mục tiêu, bằng chứng hoặc quan sát không có trong đầu vào. Thông
  tin không rõ PHẢI được đánh dấu "chưa rõ", không được đoán.
- Đầu ra AI PHẢI qua kiểm tra schema và kiểm tra quy tắc nghiệp vụ trước khi hiển thị.
- Dữ liệu mẫu/demo PHẢI là dữ liệu giả lập, được đánh dấu rõ, và KHÔNG ĐƯỢC lẫn vào dữ liệu thật.

### XII. Phát triển tăng dần (Incremental Delivery)

- Mỗi feature là một lát cắt có thể dùng và kiểm thử độc lập; KHÔNG gộp toàn bộ sản phẩm vào một
  specification.
- Release 1 PHẢI hoạt động khi chưa kết nối AI bên ngoài; mọi tính năng AI PHẢI có chế độ suy
  giảm (degraded mode) để chức năng cơ bản vẫn chạy khi AI lỗi.
- Chỉ tạo bảng/database entity cần cho feature đang triển khai.

### XIII. Khả năng xuất dữ liệu (Data Portability)

- Trung tâm PHẢI xuất được dữ liệu của mình ở định dạng phổ biến (CSV/XLSX cho dữ liệu bảng,
  JSON cho dữ liệu có cấu trúc, PDF cho tài liệu đã duyệt, tệp gốc cho tài liệu tải lên).
- Mỗi feature sở hữu dữ liệu PHẢI bổ sung dữ liệu đó vào chức năng xuất, theo đúng phân quyền,
  có xác thực lại, ghi nhật ký và chỉ chứa dữ liệu của tổ chức yêu cầu.
- Dữ liệu xuất KHÔNG ĐƯỢC chứa bí mật hệ thống (mật khẩu, token, khóa).

*Lý do:* khách hàng sở hữu dữ liệu của mình; xuất dữ liệu là điều kiện tin cậy thương mại và
phục vụ yêu cầu truy cập dữ liệu của người giám hộ.

## Định hướng và thứ tự ưu tiên sản phẩm

- Mục tiêu là **sản phẩm thương mại đầy đủ chức năng** theo Master Requirements, triển khai theo từng
  feature và release độc lập. KHÔNG ĐƯỢC loại bỏ chức năng dài hạn vì giới hạn MVP; chức năng chưa
  triển khai PHẢI nằm trong backlog với dependency rõ ràng.
- **An toàn của trẻ, bảo mật và quyền riêng tư là điều kiện bắt buộc** (nguyên tắc I, II, III, VI),
  không phải tiêu chí có thể đánh đổi để tăng số lượng chức năng hoặc cải thiện UX (M-2).
- Thứ tự ưu tiên sản phẩm **chỉ** được áp dụng khi so sánh các phương án **đã đáp ứng** các điều kiện
  bắt buộc: (1) chức năng thực sự hữu dụng; (2) UI/UX đơn giản; (3) giảm công việc cho giáo viên;
  (4) chương trình phù hợp từng trẻ; (5) giá trị cho phụ huynh; (6) hiệu quả quản lý nhiều chi nhánh;
  (7) độ tin cậy và bảo mật vượt mức bắt buộc; (8) chi phí vận hành thấp.
- Phản hồi từ 7 chi nhánh dùng để kiểm chứng nghiệp vụ và UX liên tục; quyết định sản phẩm quan
  trọng PHẢI được kiểm chứng thêm với trung tâm độc lập để tránh thiết kế chỉ phù hợp một chuỗi.

## Ràng buộc kỹ thuật và pháp lý

- **Ngôn ngữ:** tài liệu, spec, báo cáo, câu hỏi làm rõ và giao diện người dùng bằng tiếng Việt;
  tên biến, class, API, database entity, mã nguồn và commit message bằng tiếng Anh.
- **Dữ liệu:** mã hóa khi truyền tải (TLS) bắt buộc; mã hóa khi lưu trữ cho database, backup và
  file; file tài liệu chỉ truy cập qua URL ký có thời hạn ngắn sau kiểm tra quyền.
- **Pháp lý:** tuân thủ pháp luật Việt Nam hiện hành về bảo vệ dữ liệu cá nhân, đặc biệt các quy
  định về dữ liệu của trẻ em và chuyển dữ liệu ra nước ngoài. Danh mục văn bản áp dụng cụ thể và
  nghĩa vụ tương ứng PHẢI được xác định bởi đánh giá pháp lý (NB-03) và ghi vào tài liệu dự án;
  cho tới khi đó, không xử lý dữ liệu trẻ thật. Mọi tích hợp bên ngoài xử lý dữ liệu cá nhân phải
  có hồ sơ bên xử lý dữ liệu (FR-112) và được founder phê duyệt.
- **Bí mật:** KHÔNG ĐƯỢC commit secret, khóa API, dữ liệu thật vào repository.
- **API:** có kiểu dữ liệu xác định, schema validation ở biên (request/response), lỗi trả về
  không làm lộ dữ liệu nhạy cảm.
- **Background jobs:** PHẢI idempotent, có retry, lưu trạng thái và có thể phục hồi.
- **Migration:** có khả năng rollback khi phù hợp; không phá hủy dữ liệu lịch sử.

## Quy trình phát triển và cổng chất lượng

1. Quy trình mỗi feature: Specify → Clarify → Plan → Tasks → Analyze → Implement → Test → Review →
   Document → Phê duyệt phát hành, dùng các lệnh Spec-Kit thực tế đã cài (`/speckit-*`).
2. Git: bảo vệ nhánh main; làm việc trên feature branch; commit nhỏ; chạy test trước khi merge;
   không sửa feature không liên quan khi chưa được phê duyệt.
3. AI Agents: mọi agent dùng chung specification và Hiến chương; không tự ý thay đổi yêu cầu; chỉ
   chạy song song khi ranh giới module và database contract đã được thống nhất; bắt buộc có
   integration test khi ghép kết quả.
4. **Definition of Done** (mục 15 Master Requirements): spec đã duyệt; acceptance criteria đã triển
   khai; test liên quan đã chạy thành công; phân quyền đã kiểm tra; lỗi đã xử lý; UI responsive;
   toàn vẹn dữ liệu đã kiểm tra; tài liệu cập nhật; giới hạn còn tồn tại được ghi nhận; đã demo
   bằng dữ liệu giả lập. KHÔNG đánh dấu hoàn thành chỉ vì đã tạo code.
5. **Cổng phê duyệt của founder** chỉ áp dụng cho thay đổi ảnh hưởng: phạm vi sản phẩm, kiến trúc,
   bảo mật và quyền riêng tư, đề xuất giáo dục, tích hợp bên ngoài, ngân sách, triển khai
   production. Chi tiết triển khai nhỏ không cần phê duyệt.

## Governance

- Hiến chương có hiệu lực cao nhất trong dự án. Mọi review (spec, plan, PR) PHẢI kiểm tra tuân thủ;
  mục "Constitution Check" trong plan PHẢI liệt kê nguyên tắc liên quan và cách đáp ứng.
- Sửa đổi Hiến chương: đề xuất bằng văn bản (lý do, tác động, kế hoạch chuyển đổi) → founder phê
  duyệt → cập nhật phiên bản và ngày sửa đổi → rà soát các spec/plan bị ảnh hưởng.
- Phiên bản theo Semantic Versioning: MAJOR = bỏ/định nghĩa lại nguyên tắc; MINOR = thêm nguyên
  tắc/mục hoặc mở rộng đáng kể; PATCH = làm rõ câu chữ.
- Hướng dẫn vận hành cho AI agents nằm ở `CLAUDE.md`; khi mâu thuẫn, Hiến chương được ưu tiên.

**Version**: 1.2.0 | **Status**: Approved — founder phê chuẩn chính thức 2026-12-02 (kèm làm rõ phạm vi dữ liệu trẻ em) | **Ratified**: 2026-12-02 | **Last Amended**: 2026-12-02
