# Feature Specification: Nền tảng xác thực, tổ chức và tách biệt tenant

**Feature Branch**: `001-foundation-auth-tenancy`

**Created**: 2026-12-01

**Status**: Draft — đã làm rõ (2026-12-01, 2026-12-02). D-17c và D-24 đã được founder duyệt (có điều kiện). Chờ founder duyệt cổng G1 của checklist bảo mật và phê chuẩn Hiến chương trước `/speckit-implement`

**Release**: R0 — Nền tảng

**Input**: Master Requirements v2.0 — EPIC 01 (MR FR-001, FR-002, FR-003), EPIC 12 (MR FR-110, FR-111, FR-114, FR-115), mục 3 (vai trò R1–R7), mục 5 (giao diện theo vai trò), mục 8.4 (feature 001-foundation-auth-tenancy).

> **Quy ước mã:** `FR-0xx` trong tài liệu này là mã yêu cầu **cục bộ của spec 001**. Mã của Master
> Requirements được ghi là `MR FR-0xx`.

## Clarifications

### Session 2026-12-01 (founder)

- Q: Định danh đăng nhập? → A: Người có email đăng nhập bằng email. Giáo viên hoặc phụ huynh không có email được quản lý cấp **tên đăng nhập** và mật khẩu ban đầu; có cơ chế đặt lại mật khẩu an toàn; không bắt phụ huynh tạo email mới chỉ để xem báo cáo. (D-11)
- Q: Vai trò nào bắt buộc xác thực hai lớp (MFA)? → A: Bắt buộc với Quản trị viên SaaS, Chủ trung tâm và **mọi người có quyền quản trị dữ liệu hoặc phân quyền người dùng** (ở R0 gồm Quản lý chi nhánh). Giáo viên, chuyên gia, phụ huynh không bắt buộc ở giai đoạn đầu nhưng phải có biện pháp bảo vệ tài khoản và được hỗ trợ tự bật MFA. (D-16)
- Q: Thời hạn phiên? *(lịch sử — đã được thay bằng D-17c ở Session 2026-12-02 lần 3)* → A: Hết hạn khi không hoạt động: Giáo viên, Chuyên gia 7 ngày; Phụ huynh 14 ngày; Chủ trung tâm và các vai trò quản trị 12 giờ. Thời hạn tuyệt đối cấu hình được; thu hồi phiên khi đổi mật khẩu hoặc phát hiện rủi ro. (D-17)

### Session 2026-12-02 (founder)

- Q: Mô hình tách biệt tenant (D-15)? → A: Một database PostgreSQL dùng chung + Row-Level Security. RLS là lớp bảo vệ **bắt buộc nhưng không duy nhất**. Tách biệt trên mọi kênh: database, API, object storage, tác vụ nền, cache, xử lý AI, RAG/vector search, nhập/xuất, thông báo, log, sao lưu/khôi phục. Role ứng dụng không có BYPASSRLS; phải xem xét quyền chủ sở hữu bảng và FORCE RLS. Tác vụ nền có ngữ cảnh tường minh, không mặc định dùng role đặc quyền. Phải có test cho ngữ cảnh tenant thiếu, sai hoặc giả mạo.
- Q: Quản lý chi nhánh có được gán vai trò Phụ huynh? → A: Được, trong phạm vi chi nhánh. Nhưng vai trò Phụ huynh không đồng nghĩa với quyền xem hồ sơ trẻ: phải xác minh quan hệ giám hộ, có quy trình thu hồi, có audit, không cấp quyền ngoài phạm vi đã xác nhận. (D-27)
- Q: Khôi phục tài khoản? → A: QT SaaS không được là điểm phụ thuộc duy nhất. Cần: tự khôi phục mật khẩu, mã khôi phục MFA, quy trình xác minh danh tính, quy trình khi mất toàn bộ phương thức xác thực, thu hồi phiên sau đặt lại, audit, thông báo cho chủ tài khoản. Quản trị viên tổ chức không được tự ý đặt lại thông tin xác thực toàn cục của tài khoản thuộc nhiều tổ chức. → Đề xuất thiết kế 3 cấp C1/C2/C3 (D-24, **chờ duyệt**).
- Q: Thời hạn phiên cho Hành chính/Kế toán? → A: Chưa đồng ý 7 ngày khi chưa phân biệt loại phiên. Cần đề xuất riêng: access token, refresh token, idle timeout, absolute timeout, remember me, thu hồi phiên, xác thực lại. → Đề xuất D-17c (**chờ duyệt**).

### Session 2026-12-02 — lần 3 (founder)

- Q: Mô hình phiên (D-17c)? → A: Duyệt có điều kiện. Tách rõ access token, refresh token và session; xoay vòng mỗi 15 phút. Phiên thường 12 giờ. "Ghi nhớ thiết bị" chỉ cho Giáo viên, Chuyên gia, Phụ huynh (idle 7 ngày, absolute tối đa 30 ngày). Hành chính/Kế toán và vai trò quản trị không được dùng "ghi nhớ". QT SaaS chặt hơn. Thu hồi phiên khi token reuse, đổi mật khẩu, đặt lại MFA, thu hồi quyền. Xác thực lại cho thao tác nhạy cảm. Không lưu token dài hạn ở nơi không an toàn trên trình duyệt. Tránh bắt giáo viên đăng nhập/MFA nhiều lần không cần thiết.
- Q: Khôi phục tài khoản (D-24)? → A: Duyệt 3 cấp về nguyên tắc, tối ưu cho startup nhỏ; ưu tiên mã khôi phục và phương thức xác thực dự phòng. C3 phải có kiểm soát hai người thật sự độc lập, không để QT SaaS đơn phương chiếm tài khoản, không dùng mã chia đôi nếu một người truy cập được cả hai phần. Nếu chưa vận hành C3 an toàn thì để chưa kích hoạt trong pilot. → **C3 chưa kích hoạt trong pilot**; thay bằng phòng ngừa + thay thế tài khoản (FR-013c).

## Mục tiêu

Cung cấp nền móng mà mọi feature sau dựa vào: tổ chức và chi nhánh, tài khoản và phiên đăng nhập,
phân quyền theo vai trò ở ba phạm vi (tổ chức → chi nhánh → từng trẻ), tách biệt tuyệt đối dữ
liệu giữa các tổ chức, nhật ký kiểm toán, và khung giao diện riêng cho từng vai trò. Feature này
**không** chứa dữ liệu trẻ; nó tạo cơ chế để feature 002 gắn quyền theo từng trẻ.

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Khởi tạo tổ chức và kích hoạt chủ trung tâm (Priority: P1)

Quản trị viên SaaS tạo một tổ chức khách hàng (tên, thông tin liên hệ, trạng thái) và mời chủ
trung tâm. Chủ trung tâm nhận lời mời, đặt mật khẩu, thiết lập xác thực hai lớp nếu được yêu cầu,
và đăng nhập vào trang Tổng quan của tổ chức mình.

**Why this priority**: Không có tổ chức và chủ sở hữu thì không có gì khác hoạt động; đây là lát
cắt nhỏ nhất chứng minh xác thực, tenant và audit chạy được.

**Independent Test**: Trên hệ thống trống, quản trị viên SaaS tạo tổ chức "Trung tâm A" và mời một
email; người được mời kích hoạt và đăng nhập, thấy đúng tên tổ chức, và sự kiện xuất hiện trong
nhật ký kiểm toán.

**Acceptance Scenarios**:

1. **Given** quản trị viên SaaS đã đăng nhập, **When** tạo tổ chức với tên hợp lệ và mời một chủ trung tâm, **Then** tổ chức được tạo ở trạng thái "Đang hoạt động", lời mời được gửi, và nhật ký ghi nhận "tạo tổ chức" và "gửi lời mời".
2. **Given** lời mời còn hiệu lực, **When** người được mời mở liên kết và đặt mật khẩu đạt yêu cầu, **Then** tài khoản được kích hoạt với vai trò Chủ trung tâm của đúng tổ chức đó và người dùng được đưa tới trang chủ của vai trò.
3. **Given** lời mời đã hết hạn hoặc đã dùng, **When** mở liên kết, **Then** hệ thống báo lời mời không còn hiệu lực và hướng dẫn yêu cầu lời mời mới, không lộ thông tin tổ chức.
4. **Given** quản trị viên SaaS, **When** xem danh sách tổ chức, **Then** chỉ thấy thông tin quản trị (tên, trạng thái, số chi nhánh, số tài khoản) và **không** có bất kỳ đường dẫn nào tới dữ liệu trẻ.

---

### User Story 2 — Thiết lập chi nhánh và mời nhân sự theo vai trò (Priority: P1)

Chủ trung tâm tạo các chi nhánh, chỉ định quản lý chi nhánh. Chủ trung tâm hoặc quản lý chi nhánh
mời nhân sự (chuyên gia, giáo viên, nhân viên hành chính) với vai trò và phạm vi chi nhánh. Một
chuyên gia có thể được cấp quyền ở nhiều chi nhánh. Mỗi người dùng sau khi đăng nhập thấy menu và
trang chủ đúng vai trò.

**Why this priority**: 7 chi nhánh thử nghiệm cần được thiết lập trước mọi quy trình giáo dục.

**Independent Test**: Tạo 2 chi nhánh, mời 1 quản lý cho chi nhánh 1, 1 giáo viên cho chi nhánh 1,
1 chuyên gia cho cả 2 chi nhánh; mỗi người đăng nhập và thấy đúng menu vai trò và đúng danh sách
chi nhánh trong phạm vi.

**Acceptance Scenarios**:

1. **Given** chủ trung tâm, **When** tạo chi nhánh "Chi nhánh Cầu Giấy" và chỉ định một quản lý, **Then** chi nhánh xuất hiện trong danh sách và người quản lý có vai trò Quản lý chi nhánh với phạm vi đúng chi nhánh đó.
2. **Given** quản lý chi nhánh 1, **When** mời một giáo viên, **Then** chỉ có thể chọn phạm vi chi nhánh 1 và chỉ có thể gán các vai trò mà quản lý chi nhánh được phép gán (giáo viên, chuyên gia, nhân viên hành chính, phụ huynh trong chi nhánh mình).
3. **Given** quản lý chi nhánh, **When** cố gán vai trò Chủ trung tâm hoặc gán quyền ở chi nhánh khác, **Then** hệ thống từ chối và ghi nhật ký lần thử.
4. **Given** một người dùng có vai trò Chuyên gia ở chi nhánh 1 và Giáo viên ở chi nhánh 2, **When** đăng nhập, **Then** người dùng chọn/chuyển được vai trò đang làm việc và giao diện thay đổi menu tương ứng (Giáo viên: Hôm nay, Học sinh, Ghi nhận buổi học, Báo cáo, Cá nhân; Chuyên gia: Công việc chờ duyệt, Học sinh, Đánh giá, Chương trình IEP, Tiến bộ, Thư viện; Quản lý: Tổng quan, Chi nhánh, Học sinh, Nhân sự, Lịch học, Chất lượng, Tài chính, Cài đặt; Phụ huynh: Con của tôi, Tiến bộ, Báo cáo, Hoạt động tại nhà, Trao đổi). Các mục thuộc feature chưa triển khai hiển thị trạng thái "Sắp có" hoặc được ẩn theo cấu hình module.
5. **Given** chi nhánh không còn hoạt động, **When** chủ trung tâm chuyển chi nhánh sang "Ngừng hoạt động", **Then** không thể gán người mới vào chi nhánh đó; dữ liệu và lịch sử được giữ nguyên.
6. **Given** quản lý chi nhánh 1 và một giáo viên/phụ huynh không có email, **When** tạo tài khoản bằng tên đăng nhập, **Then** hệ thống tạo mã kích hoạt dùng một lần (hết hạn 72 giờ) để trao trực tiếp; người dùng đăng nhập lần đầu bằng mã và bắt buộc tự đặt mật khẩu; không ai xem lại được mật khẩu.
7. **Given** một người vừa được gán vai trò Quản lý chi nhánh nhưng chưa thiết lập MFA, **When** đăng nhập, **Then** phải thiết lập MFA trước khi dùng bất kỳ quyền quản trị nào.

---

### User Story 3 — Tách biệt dữ liệu giữa tổ chức, chi nhánh và người dùng (Priority: P1)

Mọi người dùng chỉ truy cập được dữ liệu trong phạm vi quyền của mình. Người dùng của tổ chức A
không thể đọc, sửa hay biết sự tồn tại của dữ liệu tổ chức B, kể cả khi đoán được định danh. Người
dùng trong phạm vi chi nhánh không truy cập được chi nhánh khác.

**Why this priority**: Rò rỉ dữ liệu giữa tenant là rủi ro nghiêm trọng nhất (KPI độ tin cậy: không
có sự cố rò rỉ). Đây là thuộc tính phải đúng ngay từ dòng code đầu tiên.

**Independent Test**: Bộ kiểm thử tự động tạo 2 tổ chức × 2 chi nhánh × đủ vai trò, thử mọi chức
năng của feature với định danh của tổ chức/chi nhánh khác; mọi lần thử đều bị từ chối như "không
tìm thấy" và được ghi nhật ký.

**Acceptance Scenarios**:

1. **Given** người dùng tổ chức A, **When** yêu cầu xem/sửa một chi nhánh, người dùng hoặc nhật ký thuộc tổ chức B bằng định danh hợp lệ, **Then** hệ thống trả về "không tìm thấy" (không phân biệt với định danh không tồn tại) và ghi sự kiện truy cập bị từ chối.
2. **Given** quản lý chi nhánh 1, **When** yêu cầu danh sách nhân sự, **Then** chỉ nhận nhân sự có phạm vi ở chi nhánh 1.
3. **Given** giao diện bị bỏ qua (gọi trực tiếp tới hệ thống), **When** người dùng thực hiện thao tác ngoài quyền, **Then** hệ thống vẫn từ chối — kiểm tra quyền không phụ thuộc giao diện.
4. **Given** một lỗi lập trình quên điều kiện lọc tổ chức trong một truy vấn, **When** truy vấn chạy, **Then** lớp bảo vệ thứ hai ở tầng lưu trữ dữ liệu vẫn chỉ trả dữ liệu của tổ chức hiện hành (được chứng minh bằng test cố ý bỏ điều kiện lọc).

---

### User Story 4 — Vòng đời tài khoản và phiên đăng nhập (Priority: P2)

Người dùng tự khôi phục mật khẩu; quản lý vô hiệu hóa/kích hoạt lại tài khoản; người dùng xem và
đăng xuất các phiên trên thiết bị khác; vai trò đặc quyền dùng xác thực hai lớp.

**Why this priority**: Cần trước pilot nhưng không chặn việc trình diễn luồng cơ bản.

**Independent Test**: Một giáo viên quên mật khẩu tự đặt lại; quản lý vô hiệu hóa tài khoản giáo
viên khác và tài khoản đó bị đăng xuất khỏi mọi thiết bị trong vòng 1 phút.

**Acceptance Scenarios**:

1. **Given** người dùng có địa chỉ khôi phục, **When** yêu cầu khôi phục mật khẩu, **Then** nhận liên kết dùng một lần, hết hạn sau 30 phút; phản hồi trên màn hình giống hệt nhau dù tài khoản có tồn tại hay không.
2. **Given** người dùng không có email và đã mất mã khôi phục tài khoản, **When** quên mật khẩu, **Then** khôi phục theo C2 (FR-013b): người có thẩm quyền xác minh trực tiếp rồi cấp mã đặt lại một lần; sự kiện được ghi nhật ký và người dùng nhận thông báo bảo mật.
3. **Given** quản lý có thẩm quyền (FR-010a) vô hiệu hóa một tài khoản, **When** tài khoản đó đang đăng nhập trên điện thoại, **Then** mọi phiên bị thu hồi, thao tác tiếp theo bị từ chối và người dùng được đưa về màn hình đăng nhập với thông báo phù hợp.
4. **Given** người dùng đã đăng nhập, **When** mở "Phiên đăng nhập", **Then** thấy danh sách thiết bị/phiên (loại thiết bị, thời điểm hoạt động gần nhất, vị trí ước lượng không chính xác) và có thể đăng xuất từng phiên hoặc tất cả phiên khác.
5. **Given** vai trò bắt buộc xác thực hai lớp, **When** đăng nhập lần đầu, **Then** phải thiết lập yếu tố thứ hai và nhận mã khôi phục dự phòng trước khi vào hệ thống.
6. **Given** đăng nhập sai liên tiếp quá ngưỡng, **When** tiếp tục thử, **Then** tài khoản bị tạm khóa theo thời gian tăng dần, người dùng thấy thông báo chung, và sự kiện được ghi nhật ký.
7. **Given** giáo viên dùng "ghi nhớ thiết bị" trên điện thoại cá nhân, **When** không hoạt động quá 7 ngày (phiên thường: 12 giờ; vai trò quản trị: 12 giờ, không có "ghi nhớ"; QT SaaS: 1 giờ) theo FR-017, **Then** phải đăng nhập lại; khi còn trong hạn, token được làm mới tự động mà giáo viên không phải đăng nhập hay nhập MFA lại.
8. **Given** người dùng đổi mật khẩu, **When** hoàn tất, **Then** mọi phiên khác bị thu hồi và có cảnh báo trong ứng dụng.

---

### User Story 5 — Nhật ký kiểm toán (Priority: P2)

Chủ trung tâm (và quản lý chi nhánh trong phạm vi) xem nhật ký các sự kiện quan trọng: đăng nhập
thất bại bất thường, mời/kích hoạt/vô hiệu hóa tài khoản, thay đổi vai trò và phạm vi, thay đổi
cấu hình tổ chức và chi nhánh, truy cập bị từ chối.

**Why this priority**: Truy vết là nguyên tắc Hiến chương (IX); các feature sau ghi thêm sự kiện
vào cùng nhật ký.

**Independent Test**: Thực hiện 5 thao tác quản trị khác loại, mở nhật ký và lọc được đúng 5 sự
kiện với ai/khi nào/làm gì/đối tượng nào/kết quả.

**Acceptance Scenarios**:

1. **Given** một thay đổi vai trò, **When** chủ trung tâm mở nhật ký, **Then** thấy người thực hiện, người bị thay đổi, giá trị trước/sau, thời điểm, lý do (nếu có).
2. **Given** bất kỳ người dùng nào, kể cả chủ trung tâm, **When** cố sửa hoặc xóa một bản ghi nhật ký, **Then** không có chức năng nào cho phép điều đó.
3. **Given** quản lý chi nhánh, **When** xem nhật ký, **Then** chỉ thấy sự kiện thuộc chi nhánh mình.
4. **Given** nhật ký, **When** hiển thị hoặc xuất, **Then** không chứa mật khẩu, mã xác thực, mã khôi phục hay dữ liệu nhạy cảm.

---

### User Story 6 — Thông tin tổ chức và bật/tắt module (Priority: P3)

Chủ trung tâm cập nhật thông tin trung tâm (tên, logo, địa chỉ, liên hệ, múi giờ mặc định
Asia/Ho_Chi_Minh). Quản trị viên SaaS bật/tắt module cho từng tổ chức (ví dụ: ghi chú giọng nói,
cổng phụ huynh); module tắt sẽ ẩn khỏi menu và bị từ chối ở hệ thống.

**Why this priority**: Cần cho pilot có kiểm soát (bật dần tính năng theo chi nhánh/tổ chức) nhưng không chặn R1.

**Independent Test**: Tắt module "Cổng phụ huynh" cho tổ chức A; người dùng tổ chức A không thấy menu liên quan và gọi trực tiếp chức năng bị từ chối; tổ chức B không bị ảnh hưởng.

**Acceptance Scenarios**:

1. **Given** chủ trung tâm, **When** cập nhật thông tin tổ chức, **Then** thay đổi hiển thị ngay và được ghi nhật ký với giá trị trước/sau.
2. **Given** module bị tắt cho một tổ chức, **When** người dùng của tổ chức đó truy cập chức năng thuộc module, **Then** bị từ chối với thông báo "Tính năng chưa được bật cho trung tâm".

---

### User Story 7 — Khôi phục tài khoản an toàn (Priority: P2)

Người dùng quên mật khẩu hoặc mất thiết bị MFA tự khôi phục được trong đa số trường hợp nhờ mã khôi
phục và phương thức dự phòng. Tài khoản thông thường chỉ thuộc một tổ chức được tổ chức hỗ trợ trực
tiếp. Tài khoản đặc quyền hoặc thuộc nhiều tổ chức được bảo vệ bằng phòng ngừa (bắt buộc có phương
thức dự phòng); nếu vẫn mất toàn bộ thì được thay bằng tài khoản mới, không khôi phục danh tính cũ.

**Why this priority**: Tránh khóa người dùng thật ngoài hệ thống mà không mở cửa cho chiếm tài khoản
qua "hỗ trợ khôi phục". Không có ai, kể cả QT SaaS, đơn phương chiếm được tài khoản.

**Independent Test**: Với dữ liệu giả lập: C1 bằng email, mã khôi phục tài khoản, mã khôi phục MFA và
thiết bị xác thực thứ hai; C2 cho giáo viên một tổ chức; thay thế tài khoản cho Chủ TT mất toàn bộ
phương thức. Mỗi luồng thu hồi phiên, ghi audit và gửi thông báo bảo mật.

**Acceptance Scenarios**:

1. **Given** giáo viên có email đã xác minh, **When** quên mật khẩu, **Then** tự đặt lại qua liên kết một lần (30 phút); mọi phiên cũ bị thu hồi; nhận thông báo "mật khẩu đã được thay đổi".
2. **Given** phụ huynh dùng tên đăng nhập và còn giữ phiếu mã khôi phục tài khoản, **When** quên mật khẩu, **Then** tự đặt lại bằng tên đăng nhập + một mã khôi phục; mã đó không dùng lại được; hệ thống nhắc in bộ mới khi còn ≤ 2 mã.
3. **Given** người dùng mất thiết bị MFA nhưng còn mã khôi phục MFA **hoặc** thiết bị xác thực thứ hai đã đăng ký, **When** đăng nhập, **Then** dùng phương thức dự phòng, được nhắc đăng ký lại thiết bị; nhận thông báo bảo mật.
4. **Given** giáo viên chỉ thuộc tổ chức A, không giữ vai trò quản trị, đã mất mọi phương thức C1, **When** người có thẩm quyền ở A gặp trực tiếp và ghi biên bản xác minh, **Then** người đó cấp được mã đặt lại một lần (24 giờ) và trao ngay cho người dùng; phiên bị thu hồi; audit ghi người xác minh; người dùng nhận thông báo bảo mật.
5. **Given** Chủ TT hoặc tài khoản thuộc nhiều tổ chức, **When** người dùng chưa có đủ 2 phương thức khôi phục, **Then** hệ thống nhắc liên tục và (với vai trò quản trị) chặn dùng quyền quản trị cho tới khi thiết lập đủ.
6. **Given** tài khoản thuộc loại đặc quyền hoặc nhiều tổ chức đã mất **toàn bộ** phương thức, **When** người có thẩm quyền (không phải chính chủ) xử lý, **Then** không có luồng khôi phục danh tính cũ (C3 chưa kích hoạt). Tư cách thành viên cũ bị vô hiệu hóa và mọi session bị thu hồi. Tài khoản mới được cấp nhưng **không** tự động nhận quyền của tài khoản cũ: vai trò được gán lại sau xác minh, vai trò Chủ TT chỉ do một Chủ TT khác gán. Audit giữ nguyên lịch sử và liên kết cũ – mới. Nếu tổ chức chỉ có một Chủ TT thì không có chuyển quyền trong sản phẩm.
7. **Given** Chủ TT ở tổ chức A cố đặt lại mật khẩu/MFA của tài khoản thuộc cả A và B, hoặc của một người có vai trò quản trị, **When** gửi yêu cầu C2, **Then** bị từ chối và được hướng dẫn quy trình thay thế tài khoản.

---

### Edge Cases

- Một email được mời vào hai tổ chức khác nhau: một danh tính, hai tư cách thành viên; người dùng chọn tổ chức khi đăng nhập; dữ liệu hai tổ chức không bao giờ hiển thị chung trên một màn hình.
- Mời lại người đã bị vô hiệu hóa: phải kích hoạt lại tư cách thành viên cũ (giữ lịch sử), không tạo bản sao.
- Xóa/vô hiệu hóa chủ trung tâm cuối cùng của tổ chức: bị chặn — tổ chức luôn phải có ít nhất một chủ trung tâm đang hoạt động.
- Người dùng tự hạ quyền hoặc tự vô hiệu hóa chính mình: chặn nếu làm tổ chức mất chủ sở hữu; các trường hợp khác yêu cầu xác nhận.
- Thay đổi vai trò khi người dùng đang đăng nhập: quyền mới có hiệu lực ở thao tác tiếp theo (không cần đăng xuất); quyền bị thu hồi có hiệu lực ngay.
- Tổ chức bị tạm ngừng (ví dụ hết hạn thử nghiệm): người dùng không đăng nhập được vào tổ chức đó; dữ liệu giữ nguyên; quản trị viên SaaS kích hoạt lại được.
- Hai quản lý cùng sửa một chi nhánh: lần lưu sau phát hiện xung đột và yêu cầu tải lại, không ghi đè im lặng.
- Gửi lại lời mời nhiều lần: chỉ lời mời mới nhất còn hiệu lực; giới hạn tần suất gửi.
- Mạng yếu khi đăng nhập/kích hoạt: thao tác có thể thử lại an toàn, không tạo tài khoản trùng.
- Tên tổ chức/chi nhánh tiếng Việt có dấu, trùng tên: cho phép trùng tên giữa tổ chức khác nhau; trong cùng tổ chức, tên chi nhánh phải duy nhất.
- Định danh đoán được hoặc tuần tự: không được dùng; mọi định danh công khai phải không đoán được.
- Quản trị viên SaaS cố truy cập dữ liệu trong tổ chức: bị từ chối và ghi nhật ký (cơ chế quyền hỗ trợ có thời hạn thuộc feature 013).
- Ngữ cảnh tenant **thiếu** (phiên chưa chọn tổ chức, tác vụ nền thiếu tổ chức), **sai** (tổ chức mà người dùng không còn là thành viên đang hoạt động, hoặc tổ chức bị tạm ngừng) hoặc **giả mạo** (client tự gửi định danh tổ chức trong header, body hay URL; payload tác vụ nền bị sửa): đều bị từ chối, không trả dữ liệu, có ghi nhật ký.
- Phụ huynh được gán vai trò nhưng chưa có quan hệ giám hộ được xác minh: đăng nhập được nhưng không thấy bất kỳ hồ sơ trẻ nào; giao diện hiển thị trạng thái "đang chờ trung tâm xác nhận".
- Kẻ tấn công cố khóa tài khoản Chủ TT bằng cách đăng nhập sai liên tục từ nhiều nơi: chủ tài khoản thật vẫn đăng nhập được từ thiết bị đã biết, hoặc mở khóa được qua email; Chủ TT nhận cảnh báo.
- Liên kết tải tệp bị chia sẻ cho người khác: liên kết hết hạn sau tối đa 5 phút; tệp xuất dữ liệu chỉ người yêu cầu tải được, sau khi đăng nhập.
- Tệp tải lên giả mạo định dạng (ví dụ tệp thực thi đổi đuôi thành .png): bị từ chối.
- Khôi phục từ bản sao lưu: khôi phục toàn bộ hệ thống về một thời điểm; không có thao tác ghép dữ liệu một tổ chức vào bản khôi phục của tổ chức khác.

## Requirements *(mandatory)*

### Functional Requirements

**Tổ chức và chi nhánh (MR FR-001, FR-002)**

- **FR-001**: Quản trị viên SaaS PHẢI tạo được tổ chức với tên, thông tin liên hệ, trạng thái (Đang hoạt động / Tạm ngừng) và mời ít nhất một Chủ trung tâm.
- **FR-002**: Chủ trung tâm PHẢI cập nhật được thông tin tổ chức (tên hiển thị, logo, địa chỉ, liên hệ, múi giờ).
- **FR-003**: Quản trị viên SaaS PHẢI bật/tắt được từng module cho từng tổ chức (vì module gắn với gói dịch vụ — feature 013); Chủ trung tâm xem được module nào đang bật; trạng thái module PHẢI được kiểm tra ở hệ thống cho mọi thao tác thuộc module, không chỉ ẩn trên giao diện.
- **FR-004**: Chủ trung tâm PHẢI tạo, sửa, chuyển "Ngừng hoạt động" được chi nhánh; tên chi nhánh duy nhất trong tổ chức; chi nhánh ngừng hoạt động giữ nguyên dữ liệu và lịch sử.
- **FR-005**: Chủ trung tâm PHẢI chỉ định được một hoặc nhiều Quản lý chi nhánh cho mỗi chi nhánh.

**Tài khoản và phân quyền (MR FR-003, FR-110)**

- **FR-006**: Hệ thống PHẢI hỗ trợ 7 vai trò: Quản trị viên SaaS, Chủ trung tâm, Quản lý chi nhánh, Chuyên gia giáo dục đặc biệt, Giáo viên, Phụ huynh/Người giám hộ, Nhân viên hành chính/Kế toán.
- **FR-007**: Mỗi lần gán vai trò PHẢI có phạm vi: toàn tổ chức hoặc một chi nhánh cụ thể. Một người dùng PHẢI có thể giữ nhiều vai trò ở nhiều phạm vi; Tại mỗi thời điểm người dùng làm việc với **một vai trò đang chọn**; quyền hiệu lực chỉ gồm quyền của vai trò đó, trên **hợp các phạm vi** mà vai trò đó được gán (ví dụ: Chuyên gia ở chi nhánh 1 và 2 → thấy cả hai chi nhánh). Quyền của vai trò khác không được cộng dồn.
- **FR-008**: Hệ thống PHẢI cung cấp cơ chế quyền theo **từng trẻ** (người dùng ↔ trẻ được phân công) để feature 002 sử dụng; mặc định Giáo viên chỉ được truy cập trẻ được phân công.
- **FR-008a**: Vai trò Phụ huynh (D-27) PHẢI **không** tự động cấp quyền xem bất kỳ hồ sơ trẻ nào. Quyền xem một trẻ chỉ có khi có quan hệ giám hộ **đã được xác minh** giữa người dùng và trẻ đó; quy trình xác minh thuộc feature 002. Mặc định là từ chối khi chưa có nguồn quyền. Thu hồi vai trò hoặc quan hệ giám hộ PHẢI làm mất quyền ngay ở thao tác kế tiếp. Mọi lần cấp và thu hồi PHẢI được ghi nhật ký. Quyền không được vượt quá các trẻ và phạm vi chi nhánh đã xác nhận.
- **FR-009**: Hệ thống PHẢI thực thi ma trận quyền mặc định ở mục "Ma trận quyền R0" và PHẢI kiểm tra quyền ở hệ thống cho mọi thao tác.
- **FR-010**: Người gán vai trò chỉ được gán vai trò và phạm vi không vượt quá quyền của chính mình (không leo thang đặc quyền).
- **FR-010a**: Quản lý chi nhánh chỉ được vô hiệu hóa hoặc đổi vai trò của một người khi **mọi** vai trò của người đó trong tổ chức nằm trọn trong chi nhánh của quản lý và người đó không giữ vai trò quản lý. Chủ trung tâm được làm các thao tác này với mọi người trong tổ chức mình. Vô hiệu hóa chỉ tác động tới tư cách thành viên trong tổ chức hiện hành. **Thông tin xác thực toàn cục** (mật khẩu, MFA, mã khôi phục) chỉ được đặt lại theo FR-013b/FR-013c. Quản trị viên của một tổ chức **KHÔNG ĐƯỢC** tự đặt lại thông tin xác thực của tài khoản thuộc nhiều tổ chức.
- **FR-011**: Hệ thống PHẢI hỗ trợ hai loại định danh đăng nhập (D-11):
  - **Email**: người dùng được mời qua email bằng lời mời có hạn 7 ngày, dùng một lần; kích hoạt bằng cách tự đặt mật khẩu.
  - **Tên đăng nhập do quản lý cấp** (cho giáo viên, phụ huynh không có email): người có thẩm quyền tạo tài khoản; hệ thống cấp tên đăng nhập duy nhất trên toàn hệ thống và **mã kích hoạt dùng một lần** (hết hạn sau 72 giờ, trao trực tiếp cho người dùng); lần đăng nhập đầu tiên người dùng PHẢI tự đặt mật khẩu mới. Hệ thống KHÔNG lưu hoặc hiển thị lại mật khẩu của người dùng cho bất kỳ ai.
  - **Quy tắc tên đăng nhập** (CHK005, CHK007 — founder duyệt 2026-12-03): dài 6–32 ký tự; chỉ gồm chữ cái tiếng Anh, chữ số, dấu chấm, gạch ngang, gạch dưới; không có khoảng trắng; không phân biệt hoa/thường (lưu chữ thường). Tên đăng nhập **do hệ thống tự sinh**, quản lý không tự đặt (kể cả khi thay tài khoản), dạng tiền tố vai trò + số ngẫu nhiên (ví dụ `ph.482731`): không chứa họ tên, mã tổ chức hay thông tin của trẻ. Trùng với tài khoản bất kỳ thì hệ thống tự sinh lại, không báo cho người tạo. Không có API kiểm tra tên đăng nhập tồn tại. Việc tạo tài khoản tên đăng nhập bị giới hạn 30 lần/10 phút cho mỗi người tạo.
  - Hệ thống KHÔNG ĐƯỢC yêu cầu phụ huynh tạo email mới để sử dụng. Người dùng tên đăng nhập có thể bổ sung email sau để tự khôi phục mật khẩu.
- **FR-012**: Mật khẩu PHẢI dài 10–128 ký tự; bị từ chối nếu nằm trong danh sách mật khẩu phổ biến/đã lộ, hoặc trùng/chứa email hay tên đăng nhập; KHÔNG áp đặt quy tắc ký tự phức tạp; chỉ lưu dưới dạng băm một chiều bằng thuật toán chuyên dụng cho mật khẩu, không thể khôi phục lại mật khẩu gốc.
- **FR-013**: Khôi phục tài khoản theo 3 cấp (D-24 ✅). Phản hồi của mọi luồng khôi phục không tiết lộ tài khoản có tồn tại hay không.
- **FR-013a** (C1 — tự phục vụ, ưu tiên):
  - (a) Người có email đã xác minh tự đặt lại mật khẩu qua liên kết một lần, hết hạn 30 phút.
  - (b) Tài khoản tên đăng nhập nhận **5 mã khôi phục tài khoản** dùng một lần khi kích hoạt (in trên phiếu kích hoạt), dùng để tự đặt lại mật khẩu; hệ thống nhắc tạo bộ mới khi còn ≤ 2 mã.
  - (c) Người bật MFA có 10 mã khôi phục MFA dùng một lần. Khi còn ≤ 2 mã, hệ thống hiển thị nhắc nhở. Khi hết mã nhưng thiết bị xác thực vẫn dùng được, người dùng xác thực lại bằng **mật khẩu + mã từ ứng dụng xác thực** (không chấp nhận mã khôi phục cũ) rồi tạo bộ 10 mã mới; mọi mã cũ, kể cả mã chưa dùng, hết hiệu lực ngay; ghi audit `auth.mfa.recovery_regenerated` và gửi thông báo bảo mật. Mất toàn bộ phương thức xác thực → áp dụng C2/C3 (D-24). Không có đường nào bỏ qua MFA (CHK015 — founder duyệt 2026-12-03).
  - (d) Người dùng đăng ký được **tối đa 2 thiết bị xác thực** (phương thức dự phòng).
- **FR-013b** (C2 — tổ chức hỗ trợ): **chỉ** áp dụng cho tài khoản (1) chỉ thuộc tổ chức hiện hành và (2) không giữ vai trò bắt buộc MFA, khi đã mất mọi phương thức C1. Quy trình:
  - Người có thẩm quyền (Chủ TT; hoặc Quản lý chi nhánh khi thỏa điều kiện phạm vi của FR-010a) PHẢI **gặp mặt trực tiếp** người dùng; không chấp nhận gọi video hay điện thoại.
  - Ghi biên bản xác minh: người xác minh, phương thức, loại giấy tờ đã xem, thời điểm. **Không lưu số hay bản sao giấy tờ.**
  - Cấp mã đặt lại một lần, hết hạn 24 giờ, trao ngay cho người dùng. Người dùng được nhắc thiết lập phương thức C1 ngay.
  - Người xác minh không được là chính chủ tài khoản.
- **FR-013c** (C3 — tài khoản đặc quyền hoặc thuộc nhiều tổ chức mất toàn bộ phương thức): **chưa kích hoạt trong pilot** (cờ `recovery_c3` tắt; 001 không có luồng khôi phục danh tính cũ cho loại tài khoản này). Thay vào đó:
  - (a) **Phòng ngừa:** tài khoản giữ vai trò bắt buộc MFA, và tài khoản thuộc nhiều tổ chức, PHẢI duy trì ≥ 2 phương thức khôi phục: mã khôi phục, cộng thêm email đã xác minh hoặc thiết bị xác thực thứ hai. Thiếu thì bị nhắc liên tục; vai trò quản trị bị chặn dùng quyền quản trị cho tới khi đủ.
  - (b) **Thay thế tài khoản:** nếu vẫn mất toàn bộ phương thức, người có thẩm quyền ở từng tổ chức thực hiện:
    - Vô hiệu hóa tư cách thành viên cũ và **thu hồi toàn bộ session** của tài khoản cũ.
    - Cấp tài khoản mới qua lời mời hoặc tài khoản tên đăng nhập như bình thường.
    - **Không tự động chuyển quyền** từ tài khoản cũ sang tài khoản mới. Mọi vai trò của tài khoản mới phải được người có thẩm quyền xác minh và gán lại theo FR-010/FR-010a, với audit riêng.
    - **Không làm mất lịch sử audit** và không làm mất liên kết giữa tài khoản cũ với các hành động đã thực hiện. Audit ghi liên kết cũ – mới.
    - Người thực hiện không được là chủ tài khoản cũ hay chủ tài khoản mới. Không ai được tự chiếm quyền sở hữu tổ chức qua quy trình này: vai trò Chủ TT cho tài khoản mới chỉ do **một Chủ TT khác đang hoạt động** gán.
    - Nếu tổ chức chỉ có **một** Chủ TT và người đó mất toàn bộ phương thức: sản phẩm **không** có cơ chế chuyển quyền sở hữu. Việc xử lý nằm ngoài phạm vi 001 và phải theo quy trình có kiểm soát được founder duyệt sau này. Đây là lý do có cảnh báo D-24a.
  - (c) Không ai, kể cả Quản trị viên SaaS, có chức năng trong sản phẩm để đặt lại thông tin xác thực của loại tài khoản này.
  - (d) Điều kiện kích hoạt C3 sau này: có ≥ 2 người vận hành có quyền hạ tầng tách biệt; nhật ký kiểm toán được neo ra ngoài tầm kiểm soát của một người; quy trình có chi phí chấp nhận được; rà soát bảo mật độc lập; founder duyệt.
- **FR-013d**: Mọi lần đặt lại mật khẩu, đặt lại MFA hoặc tạo lại mã khôi phục PHẢI thu hồi mọi phiên của tài khoản (theo danh sách nguyên nhân thu hồi gốc ở FR-017; trừ phiên đang thực hiện khi người dùng tự đổi), vô hiệu mọi token khôi phục còn hạn, và ghi nhật ký.
- **FR-013e**: Tài khoản tên đăng nhập khi được thêm vào tổ chức thứ hai PHẢI có email đã xác minh hoặc thiết bị xác thực, cộng mã khôi phục hợp lệ (FR-013c(a)). D-24a ✅: khi tổ chức chỉ có 1 Chủ TT đang hoạt động, hệ thống **khuyến nghị và cảnh báo** (Tổng quan, checklist onboarding) nhưng **không** cản trở đăng ký hay sử dụng của trung tâm nhỏ. Cấu hình "bắt buộc ≥ 2 Chủ TT hoặc 2 người có thẩm quyền phù hợp" có sẵn cho tương lai, mặc định **tắt**.
- **FR-014**: Hệ thống PHẢI hỗ trợ xác thực hai lớp bằng ứng dụng tạo mã xác thực theo chuẩn mở (dùng được với các ứng dụng xác thực phổ biến, không phụ thuộc SMS) và mã khôi phục dự phòng (D-16):
  - **Bắt buộc** với Quản trị viên SaaS, Chủ trung tâm, và mọi vai trò có quyền phân quyền người dùng hoặc quản trị/xuất dữ liệu hàng loạt (ở R0: Quản lý chi nhánh). Người được gán một vai trò như vậy PHẢI thiết lập MFA trước khi dùng được quyền đó.
  - **Tùy chọn** với Giáo viên, Chuyên gia, Phụ huynh, Hành chính/Kế toán; người dùng tự bật được trong trang Cá nhân.
  - Biện pháp bảo vệ cho tài khoản không bật MFA: kiểm tra mật khẩu đã lộ (FR-012), giới hạn tần suất và khóa tăng dần (FR-018), thông báo đăng nhập từ thiết bị mới (FR-016a), thu hồi phiên khi có rủi ro (FR-017).
  - Mất thiết bị MFA: dùng thiết bị xác thực thứ hai hoặc mã khôi phục MFA (C1). Nếu mất cả hai: theo C2 (FR-013b) nếu đủ điều kiện, nếu không thì thay thế tài khoản (FR-013c(b)); có ghi nhật ký.
- **FR-015**: Quản lý có thẩm quyền PHẢI vô hiệu hóa/kích hoạt lại được tư cách thành viên; vô hiệu hóa PHẢI thu hồi mọi phiên của người đó trong vòng 1 phút.
- **FR-016**: Người dùng PHẢI xem được các phiên đăng nhập của mình và đăng xuất từng phiên hoặc tất cả phiên khác; đổi mật khẩu PHẢI thu hồi mọi phiên khác. Không giới hạn số phiên đồng thời của một người dùng; người dùng luôn xem và thu hồi được từng phiên.
- **FR-016a**: Khi đăng nhập từ thiết bị/trình duyệt chưa từng dùng, hệ thống PHẢI tạo thông báo trong ứng dụng và (nếu có email) gửi email cảnh báo không chứa dữ liệu nhạy cảm, kèm hướng dẫn thu hồi phiên. Thiết bị **đầu tiên** được đăng ký khi kích hoạt tài khoản hợp lệ chỉ được ghi nhật ký kiểm toán, không gửi cảnh báo; mọi thiết bị mới sau đó PHẢI được cảnh báo. Đặt lại MFA hay khôi phục tài khoản không phải lý do để bỏ qua cảnh báo. Cookie thiết bị không bao giờ là căn cứ xác thực duy nhất (founder duyệt 2026-12-02).
- **FR-016b**: Hệ thống PHẢI gửi **thông báo bảo mật** cho chủ tài khoản (trong ứng dụng và qua email nếu có) khi: đổi hoặc đặt lại mật khẩu; bật, tắt hoặc đặt lại MFA; tạo lại mã khôi phục; thêm hoặc đổi email; đăng nhập từ thiết bị mới; tài khoản bị khóa tạm; có yêu cầu khôi phục C2; thêm hoặc xóa thiết bị xác thực; bị thu hồi phiên bởi người khác. Thông báo không chứa mật khẩu, mã hay dữ liệu trẻ, và có hướng dẫn xử lý nếu thay đổi không phải do chính chủ thực hiện.
- **FR-017**: Phiên đăng nhập (D-17c ✅ có điều kiện). Ba khái niệm tách biệt:
  - **Session**: bản ghi phía máy chủ, chứa người dùng, ngữ cảnh, thời hạn, cờ "ghi nhớ thiết bị", trạng thái thu hồi. Đây là nguồn sự thật duy nhất; mọi request đều được đối chiếu với session.
  - **Access token**: token ngắn hạn **15 phút**, dùng cho mọi request API.
  - **Refresh token**: dùng **một lần**, mỗi lần dùng sinh access token mới **và** refresh token mới (xoay vòng). Hiệu lực tối đa bằng idle timeout và không vượt absolute timeout của session. Dùng lại refresh token đã dùng (token reuse) → thu hồi toàn bộ session và gửi thông báo bảo mật.
  - **Lưu trữ trên trình duyệt:** cả hai token chỉ nằm trong cookie mà JavaScript **không đọc được**, chỉ gửi qua HTTPS, chỉ gửi cho chính site (refresh token còn giới hạn đường dẫn ở endpoint làm mới). **KHÔNG ĐƯỢC** lưu token hay thông tin xác thực trong localStorage, sessionStorage, IndexedDB hay bộ nhớ đệm offline.

  | Vai trò | Phiên thường (idle / absolute) | "Ghi nhớ thiết bị" (idle / absolute) |
  |---|---|---|
  | Giáo viên, Chuyên gia, Phụ huynh | 12 giờ / 12 giờ | 7 ngày / tối đa 30 ngày |
  | Hành chính/Kế toán | 12 giờ / 12 giờ | Không cho phép |
  | Chủ trung tâm, Quản lý chi nhánh | 12 giờ / 12 giờ | Không cho phép |
  | Quản trị viên SaaS | 1 giờ / 8 giờ (ngữ cảnh nền tảng) | Không cho phép |

  - "Ghi nhớ thiết bị" chỉ có khi người dùng chủ động xác nhận đang dùng thiết bị cá nhân, và mọi vai trò của họ ở tổ chức đang chọn đều cho phép. Tổ chức có thể tắt chức năng này. Tổ chức chỉ được rút ngắn thời hạn, không được kéo dài.
  - Người giữ nhiều vai trò áp mức **chặt nhất** trong các vai trò ở tổ chức đang chọn.
  - **Trải nghiệm:** giáo viên/phụ huynh dùng "ghi nhớ thiết bị" không phải đăng nhập lại khi còn trong hạn. Việc làm mới token diễn ra tự động, người dùng không nhận thấy. Người không bắt buộc MFA chỉ phải nhập MFA (nếu tự bật) khi đăng nhập mới, không phải mỗi lần làm mới token.
  - Phiên PHẢI bị thu hồi (danh sách gốc), có hiệu lực ngay ở request kế tiếp, khi:
    - phát hiện token reuse;
    - đổi hoặc đặt lại mật khẩu (trừ phiên đang thực hiện đổi);
    - đặt lại MFA, hoặc xóa thiết bị xác thực đang dùng cho phiên;
    - thu hồi quyền truy cập: vô hiệu hóa tài khoản/tư cách thành viên, thu hồi vai trò, tổ chức bị tạm ngừng (với ngữ cảnh tổ chức đó);
    - người dùng tự đăng xuất hoặc thu hồi từ xa;
    - khóa tài khoản do đăng nhập sai;
    - người dùng báo mất thiết bị;
    - ứng phó sự cố (FR-035a).
  - Thao tác nhạy cảm PHẢI yêu cầu xác thực lại nếu lần xác thực gần nhất đã quá 15 phút. Vai trò bắt buộc MFA phải nhập cả mã MFA. Danh sách thao tác nhạy cảm: đổi mật khẩu; đổi email; tắt MFA, thêm/xóa thiết bị xác thực hoặc tạo lại mã khôi phục; gán hoặc thu hồi vai trò; vô hiệu hóa hoặc kích hoạt lại thành viên; cấp mã đặt lại C2 hoặc thay thế tài khoản; xuất dữ liệu; thay đổi trạng thái tổ chức hoặc module.
- **FR-018**: Hệ thống PHẢI giới hạn tần suất và chống dò mật khẩu (brute force) cho mọi điểm nhập bí mật. Bảng dưới là ngưỡng tối thiểu; plan có thể chặt hơn:

  | Điểm nhập | Theo tài khoản/định danh | Theo nguồn truy cập |
  |---|---|---|
  | Mật khẩu đăng nhập | Sau 5 lần sai: chờ tăng dần 1 → 5 → 15 → 60 phút | 30 lần/10 phút |
  | Mã MFA và mã khôi phục MFA | 5 lần sai/phiên chờ MFA thì hủy phiên chờ; 10 lần sai/giờ thì khóa xác minh MFA 60 phút | 30 lần/10 phút |
  | Mã kích hoạt, mã đặt lại C2, mã khôi phục tài khoản | Sau 5 lần sai: chờ tăng dần như mật khẩu. Mã **không** bị vô hiệu chỉ vì nhập sai (tránh kẻ gian phá mã của người khác); chỉ vô hiệu sau 20 lần sai | 20 lần/10 phút |
  | Yêu cầu quên mật khẩu | 3 yêu cầu/giờ/tài khoản | 10 yêu cầu/giờ |
  | Gửi lại lời mời | 5 lần/ngày/người nhận | — |
  | Tạo yêu cầu khôi phục C2 | 3 yêu cầu/ngày/tài khoản; 10 yêu cầu/ngày/người tạo | — |
  | Liên kết mở khóa, liên kết làm mới token sai | 5 lần sai/liên kết rồi vô hiệu; mỗi tài khoản tối đa 5 thông báo khôi phục/ngày | 20 lần/10 phút |

  Chống lợi dụng việc khóa để tấn công từ chối dịch vụ: thời gian chờ được áp theo cặp (tài khoản, nguồn truy cập). Khóa toàn tài khoản chỉ khi có nhiều nguồn cùng thất bại. Khi đó chủ tài khoản vẫn đăng nhập được từ thiết bị đã biết hoặc mở khóa qua email, và nhận thông báo bảo mật. Chống rải mật khẩu (một mật khẩu thử trên nhiều tài khoản): một nguồn thử thất bại trên > 10 tài khoản khác nhau trong 10 phút bị chặn 60 phút.
- **FR-019**: Người dùng nhiều vai trò hoặc nhiều tổ chức PHẢI chọn/chuyển được tổ chức và vai trò đang làm việc; mọi thao tác chỉ áp dụng trong ngữ cảnh đang chọn.
- **FR-020**: Mỗi tổ chức PHẢI luôn có ít nhất một Chủ trung tâm đang hoạt động.

**Tách biệt tenant (MR FR-110, Hiến chương VI)**

- **FR-021**: Mọi dữ liệu thuộc tổ chức PHẢI gắn với đúng một tổ chức; mọi truy xuất PHẢI giới hạn theo tổ chức trong ngữ cảnh hiện hành.
- **FR-021a**: Tách biệt tenant PHẢI áp dụng cho **11 kênh**. Feature 001 PHẢI đáp ứng các kênh mình sở hữu; với kênh chưa có trong 001, feature tạo ra kênh đó PHẢI định nghĩa cách tách biệt trong plan (Hiến chương VI):

  | Kênh | Yêu cầu | Trong 001 |
  |---|---|---|
  | (1) Database | Lớp ứng dụng + RLS (FR-022, FR-022a) | Có |
  | (2) API | Ngữ cảnh chỉ lấy từ phiên phía máy chủ (FR-022b); ngoài phạm vi → không tìm thấy (FR-023) | Có |
  | (3) Object storage | Tệp lưu tách theo tổ chức; chỉ tải qua kiểm tra quyền và liên kết ngắn hạn (FR-031) | Có |
  | (4) Tác vụ nền | Ngữ cảnh tổ chức tường minh, được kiểm tra khi tạo và khi chạy; chạy bằng role ứng dụng, không mặc định dùng role đặc quyền (FR-022b) | Có |
  | (5) Cache | Nếu dùng, khóa cache PHẢI chứa định danh tổ chức; không dùng chung giữa tổ chức | Chưa dùng |
  | (6) Xử lý AI | Mỗi yêu cầu AI mang ngữ cảnh một tổ chức; không trộn dữ liệu nhiều tổ chức trong một yêu cầu; quota theo tổ chức | 006, 010 |
  | (7) RAG/vector search | Chỉ mục và truy vấn lọc theo tổ chức (cộng nội dung chung đã duyệt của nền tảng); test chéo tenant | 010 (nếu dùng) |
  | (8) Nhập/xuất dữ liệu | Chỉ dữ liệu của tổ chức người yêu cầu; tệp xuất bị giới hạn theo người yêu cầu | Có (xuất), 002 (nhập) |
  | (9) Thông báo | Nội dung và người nhận chỉ thuộc tổ chức nguồn; thông báo bảo mật chỉ gửi chủ tài khoản | Có (thông báo bảo mật) |
  | (10) Log và nhật ký | Gắn tổ chức; không chứa dữ liệu nhạy cảm; người dùng không xem được log/nhật ký tổ chức khác | Có |
  | (11) Sao lưu/khôi phục | Bản sao lưu mã hóa; chỉ khôi phục toàn hệ thống về một thời điểm; không ghép dữ liệu giữa tổ chức | Có |
- **FR-022**: Hệ thống PHẢI có lớp bảo vệ thứ hai ở tầng lưu trữ dữ liệu, độc lập với logic ứng dụng, ngăn trả về dữ liệu tổ chức khác ngay cả khi truy vấn thiếu điều kiện lọc.
- **FR-022a**: Mọi bảng PHẢI được **phân loại** trong một danh mục thống nhất: *tenant* (dữ liệu tổ chức), *user* (dữ liệu cá nhân của danh tính, không thuộc tổ chức), *platform* (quản trị nền tảng), *global* (danh mục không chứa dữ liệu cá nhân). Bảng chưa phân loại làm CI thất bại. Mỗi loại có quy tắc bảo vệ riêng: tenant theo tổ chức; user theo chủ danh tính; platform chỉ cho role nền tảng. Mọi bảng tenant, user, platform PHẢI bật `ENABLE` + `FORCE ROW LEVEL SECURITY` và có policy cho **từng** role được truy cập. Role ứng dụng (kể cả role chạy tác vụ nền) KHÔNG ĐƯỢC có `BYPASSRLS` và KHÔNG ĐƯỢC là chủ sở hữu bảng. Role đặc quyền chỉ dùng cho migration. Kiểm tra tự động trong CI xác nhận các điều kiện này theo danh mục.
- **FR-022b**: Ngữ cảnh tenant PHẢI chỉ được xác định từ phiên phía máy chủ (người dùng, tổ chức đang chọn, vai trò). Định danh tổ chức do client gửi (header, body, URL) PHẢI bị bỏ qua khi xác định ngữ cảnh. Nếu client gửi giá trị khác ngữ cảnh phiên, yêu cầu bị từ chối và ghi nhật ký. Ngữ cảnh **thiếu** → từ chối. Ngữ cảnh **sai** (không còn membership đang hoạt động, tổ chức bị tạm ngừng, vai trò đã bị thu hồi) → từ chối và yêu cầu chọn lại ngữ cảnh. Với tác vụ nền: ngữ cảnh được kiểm tra khi tạo (người tạo có quyền trong tổ chức đó) **và** khi chạy (tổ chức còn hoạt động); payload thiếu hoặc mâu thuẫn ngữ cảnh → tác vụ thất bại an toàn, không xử lý dữ liệu, có cảnh báo. Mọi tác vụ thuộc tổ chức PHẢI có người tạo (người dùng, hoặc tác nhân hệ thống nằm trong danh sách trắng). Ràng buộc (loại tác vụ, tổ chức, người tạo, khóa chống trùng) PHẢI được **ký** khi tạo và kiểm tra chữ ký khi chạy, để phát hiện payload bị sửa.
- **FR-023**: Truy cập tới tài nguyên ngoài phạm vi PHẢI trả về kết quả "không tìm thấy" không phân biệt được với tài nguyên không tồn tại, và PHẢI được ghi nhật ký.
- **FR-024**: Định danh tài nguyên hiển thị ra ngoài PHẢI không đoán được (không tuần tự).
- **FR-025**: Quản trị viên SaaS KHÔNG ĐƯỢC có quyền đọc dữ liệu nghiệp vụ trong tổ chức (hồ sơ trẻ và mọi dữ liệu chuyên môn) theo mặc định; chỉ truy cập dữ liệu quản trị (tổ chức, trạng thái, số lượng, cấu hình module).
- **FR-025a**: Tài khoản Quản trị viên SaaS PHẢI được tạo bằng quy trình khởi tạo có kiểm soát; bắt buộc MFA; thu hồi ngay khi người đó thôi đảm nhiệm. Danh sách QT SaaS PHẢI xem được và có audit. Chức năng nền tảng chỉ dùng được khi phiên đang ở **ngữ cảnh nền tảng** (không ở ngữ cảnh một tổ chức), áp thời hạn phiên của QT SaaS (FR-017). Mọi thao tác của QT SaaS ảnh hưởng tới một tổ chức (tạm ngừng, bật/tắt module) PHẢI được thông báo cho Chủ TT của tổ chức đó.

**Nhật ký kiểm toán (MR FR-114)**

- **FR-026**: Hệ thống PHẢI ghi nhật ký append-only cho: đăng nhập thành công/thất bại, khóa tài khoản, vượt giới hạn tần suất, mọi bước khôi phục tài khoản C1/C2 (yêu cầu, xác minh, hoàn tất), thay thế tài khoản (liên kết cũ – mới), thêm/xóa thiết bị xác thực, phát hiện token reuse, bật/tắt/đặt lại MFA, tạo lại mã khôi phục, mời/kích hoạt/vô hiệu hóa, gán/thu hồi vai trò và phạm vi, tạo/sửa/ngừng tổ chức và chi nhánh, bật/tắt module, truy cập bị từ chối, ngữ cảnh tenant bị từ chối (thiếu/sai/giả mạo), xuất và tải dữ liệu, thao tác của QT SaaS.
- **FR-027**: Mỗi bản ghi nhật ký PHẢI có: thời điểm, tổ chức, người thực hiện (hoặc "hệ thống"), hành động, loại và định danh đối tượng, kết quả, giá trị trước/sau với thay đổi cấu hình/quyền, lý do (nếu có), thông tin thiết bị/mạng ở mức cần thiết.
- **FR-028**: Chủ trung tâm PHẢI xem, lọc (theo thời gian, người, loại hành động, chi nhánh) và xuất nhật ký của tổ chức; Quản lý chi nhánh xem, lọc và xuất nhật ký thuộc chi nhánh mình. Không ai sửa/xóa được nhật ký qua sản phẩm.
- **FR-028a**: Nhật ký kiểm toán PHẢI được bảo vệ: (a) không có chức năng hay quyền nào trong sản phẩm cho phép sửa hoặc xóa; (b) có khả năng **phát hiện sửa đổi** (mỗi bản ghi liên kết với bản ghi trước bằng mã kiểm tra toàn vẹn), với kiểm tra định kỳ tự động và cảnh báo khi phát hiện bất thường; (c) quyền đọc giới hạn theo FR-028; (d) có trong bản sao lưu; (e) lưu tối thiểu 2 năm (giả định, chốt ở 014 và ý kiến pháp lý).
- **FR-029**: Nhật ký **kiểm toán** KHÔNG ĐƯỢC chứa mật khẩu, mã, token, mã khôi phục hoặc dữ liệu nhạy cảm của trẻ (quy định cho log kỹ thuật: FR-032a).

**Bảo vệ dữ liệu và độ tin cậy (MR FR-111, FR-115)**

- **FR-030**: Mọi kết nối PHẢI được mã hóa khi truyền tải; dữ liệu lưu trữ, bản sao lưu và tệp PHẢI được mã hóa khi lưu trữ.
- **FR-031**: Hệ thống PHẢI cung cấp kho tệp dùng chung cho các feature sau. Yêu cầu: (a) mọi lượt tải xuống phải qua kiểm tra quyền tại thời điểm yêu cầu; (b) liên kết tải có hạn **tối đa 5 phút**; (c) không có liên kết công khai vĩnh viễn; (d) tệp xuất dữ liệu chỉ người yêu cầu tải được (phải đang đăng nhập) và tự hết hạn sau **24 giờ**; (e) tên lưu trữ ngẫu nhiên, không chứa tên tệp gốc hay tên người.
- **FR-031a**: Tệp tải lên PHẢI được kiểm tra: định dạng xác định theo **nội dung tệp**, không theo đuôi tên; chỉ chấp nhận danh sách định dạng cho phép của từng mục đích (logo: PNG, JPEG, WebP; không chấp nhận SVG, tệp nén, tệp thực thi); giới hạn kích thước theo mục đích (logo ≤ 1 MB); ảnh được xử lý lại để loại bỏ siêu dữ liệu (metadata) và nội dung ẩn. Feature nhận tài liệu nhạy cảm (002 trở đi) PHẢI bổ sung quét mã độc trong plan của mình.
- **FR-032**: Dữ liệu nhạy cảm KHÔNG ĐƯỢC xuất hiện trong địa chỉ trang (URL), thông báo lỗi hiển thị cho người dùng, hay dịch vụ giám sát bên ngoài.
- **FR-032a**: Log kỹ thuật KHÔNG ĐƯỢC chứa: mật khẩu, mã MFA, mã khôi phục, mã kích hoạt, token, cookie, nội dung request/response, dữ liệu trẻ, nội dung tệp. Log chỉ ghi các trường nằm trong danh sách được phép. Log được giữ **30 ngày**; quyền đọc log chỉ dành cho người vận hành được chỉ định. Một kiểm tra tự động quét log sau bộ test để phát hiện dữ liệu nhạy cảm.
- **FR-033**: Hệ thống PHẢI sao lưu tự động: bản sao lưu mã hóa, lưu tại vị trí theo đánh giá D-05; khôi phục được theo thời điểm với **RPO ≤ 15 phút** và **RTO ≤ 4 giờ**. Chỉ người vận hành được chỉ định (bắt buộc MFA) được khôi phục. Bản sao lưu giữ 35 ngày (quan hệ với yêu cầu xóa dữ liệu được chốt ở 014). Quy trình khôi phục PHẢI được diễn tập thành công trước pilot và hằng tháng sau đó.
- **FR-034**: Hệ thống PHẢI cung cấp hạ tầng xử lý tác vụ nền dùng chung có thử lại, lưu trạng thái, chống xử lý trùng (idempotency) cho các feature sau.
- **FR-035**: Hệ thống PHẢI giám sát lỗi ứng dụng và tác vụ nền, cảnh báo cho founder khi tỷ lệ lỗi tăng bất thường.
- **FR-035a** (phản ứng sự cố bảo mật): PHẢI có quy trình bằng văn bản gồm: phát hiện và phân loại mức độ; cô lập (thu hồi phiên, tạm ngừng tổ chức hoặc tài khoản, xoay vòng bí mật); thông báo cho founder trong vòng **1 giờ** kể từ khi phát hiện; thông báo cho trung tâm bị ảnh hưởng và cơ quan có thẩm quyền theo thời hạn pháp luật (do NB-03 xác định); lưu bằng chứng; rà soát sau sự cố. Quy trình được diễn tập (tabletop) ít nhất một lần trước pilot.
- **FR-035b** (quản lý bí mật): bí mật hệ thống (khóa mã hóa, mật khẩu DB, khóa dịch vụ) PHẢI nằm ngoài repository, chỉ người cần mới truy cập được, có phiên bản để xoay vòng; được xoay vòng định kỳ (tối thiểu 12 tháng/lần) và ngay khi nghi lộ hoặc khi người có quyền truy cập rời dự án. Repository được quét bí mật tự động.
- **FR-035c**: Lỗ hổng trong thư viện phụ thuộc PHẢI được xử lý trong thời hạn: mức nghiêm trọng (critical) ≤ 7 ngày, mức cao (high) ≤ 30 ngày. Trình duyệt PHẢI được chỉ dẫn chống nhúng trang trái phép và giới hạn nguồn nội dung (security headers).
- **FR-035d**: PHẢI duy trì tài liệu mô hình đe dọa (`threat-model.md`). Mỗi yêu cầu bảo mật truy vết về một mối đe dọa. Tài liệu được cập nhật ở mỗi feature mới.

**Giao diện (Master Req. mục 5)**

- **FR-036**: Giao diện PHẢI bằng tiếng Việt, responsive trên điện thoại và máy tính, có thể cài như ứng dụng trên màn hình chính điện thoại; mỗi vai trò có menu và trang chủ riêng theo mục 5.2–5.5 Master Requirements.
- **FR-036a**: Trước khi kích hoạt tài khoản, người dùng PHẢI được xem thông báo xử lý dữ liệu cá nhân của tài khoản (mục đích, dữ liệu, thời hạn, quyền của họ). Nội dung do NB-03 cung cấp. **Chưa có nội dung đã duyệt thì không được kích hoạt tài khoản cho người dùng thật** (môi trường giả lập dùng nội dung mẫu có đánh dấu). Khi nhân sự nghỉ việc, tài khoản bị vô hiệu hóa; dữ liệu cá nhân được giữ hoặc ẩn danh theo chính sách lưu trữ (014).
- **FR-037**: Mọi màn hình của feature PHẢI có trạng thái đang tải, rỗng, lỗi; thao tác vô hiệu hóa/thu hồi quyền PHẢI có bước xác nhận nêu rõ hậu quả.
- **FR-038**: Hệ thống PHẢI có bộ dữ liệu giả lập (2 tổ chức, nhiều chi nhánh, đủ vai trò) được đánh dấu rõ là giả lập, dùng cho demo và kiểm thử.
- **FR-039**: Chủ trung tâm PHẢI xuất được dữ liệu quản trị của tổ chức (thông tin tổ chức, chi nhánh, danh sách nhân sự, vai trò và phạm vi, nhật ký kiểm toán) ở định dạng phổ biến (CSV và XLSX); thao tác xuất yêu cầu xác thực lại, được ghi nhật ký và không bao gồm mật khẩu, mã hay token. Các feature sau PHẢI bổ sung dữ liệu của mình vào chức năng xuất theo nguyên tắc chung (Hiến chương — Khả năng xuất dữ liệu). Tệp CSV/XLSX PHẢI được chống chèn công thức: giá trị bắt đầu bằng ký tự có thể bị hiểu là công thức được vô hiệu hóa.

### Ma trận quyền R0 (mặc định)

| Hành động | QT SaaS | Chủ TT | QL chi nhánh | Chuyên gia | Giáo viên | Phụ huynh | Hành chính |
|---|---|---|---|---|---|---|---|
| Tạo/tạm ngừng tổ chức | ✔ | — | — | — | — | — | — |
| Bật/tắt module | ✔ | xem | — | — | — | — | — |
| Sửa thông tin tổ chức | — | ✔ | — | — | — | — | — |
| Tạo/sửa/ngừng chi nhánh | — | ✔ | sửa thông tin CN mình | — | — | — | — |
| Mời & gán vai trò | Chủ TT | mọi vai trò (trừ QT SaaS) | GV, CG, HC, PH trong CN mình | — | — | — | — |
| Vô hiệu hóa tài khoản (tư cách thành viên) | — | ✔ | chỉ khi thỏa FR-010a | — | — | — | — |
| Tạo tài khoản tên đăng nhập + mã kích hoạt | — | ✔ | chỉ trong CN mình, cho GV/PH/HC | — | — | — | — |
| Xuất dữ liệu quản trị tổ chức (FR-039) | — | ✔ | — | — | — | — | — |
| Cấp mã đặt lại mật khẩu/đặt lại MFA cho người khác — C2 (FR-013b) | — | ✔ nếu tài khoản chỉ thuộc tổ chức mình và không giữ vai trò bắt buộc MFA, sau xác minh trực tiếp | chỉ khi thỏa điều kiện phạm vi FR-010a, sau xác minh trực tiếp | — | — | — | — |
| Thay thế tài khoản mất toàn bộ phương thức — FR-013c(b) | — | ✔ | trong CN mình, không với vai trò quản lý | — | — | — | — |
| Xem danh sách nhân sự | — | toàn tổ chức | CN mình | CN được cấp | — | — | CN được cấp |
| Xem nhật ký kiểm toán | sự kiện cấp nền tảng | toàn tổ chức | CN mình | — | — | — | — |
| Xuất nhật ký kiểm toán (FR-028) | — | toàn tổ chức | CN mình | — | — | — | — |
| Quản lý phiên của chính mình | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Đọc dữ liệu trẻ (feature 002+) | **không** | theo spec 002 | theo spec 002 | được phân công / CN được cấp | được phân công | con mình | trường hành chính |

Ghi chú: vai trò Phụ huynh không cấp quyền đọc hồ sơ trẻ khi chưa có quan hệ giám hộ đã xác minh (FR-008a).

Chú thích: CN = chi nhánh; "—" = không có quyền.

### Key Entities *(include if feature involves data)*

- **Organization (Tổ chức)**: khách hàng SaaS; tên, thông tin liên hệ, múi giờ, trạng thái, cấu hình module. Ranh giới tenant.
- **Branch (Chi nhánh)**: thuộc một tổ chức; tên (duy nhất trong tổ chức), địa chỉ, trạng thái.
- **User (Danh tính người dùng)**: một con người; định danh đăng nhập, thông tin hiển thị, trạng thái xác thực hai lớp. Có thể thuộc nhiều tổ chức.
- **Membership (Tư cách thành viên)**: liên kết User ↔ Organization; trạng thái (Đã mời / Đang hoạt động / Vô hiệu hóa); lịch sử.
- **RoleAssignment (Gán vai trò)**: Membership + vai trò + phạm vi (toàn tổ chức hoặc một chi nhánh); người gán, thời điểm.
- **Invitation (Lời mời)**: dùng một lần, có hạn, gắn với tổ chức và vai trò dự kiến.
- **Session (Phiên đăng nhập)**: thuộc User; thiết bị, thời điểm tạo/hoạt động gần nhất, ngữ cảnh tổ chức/vai trò, trạng thái thu hồi.
- **AuditEvent (Sự kiện kiểm toán)**: bất biến; các trường ở FR-027.
- **ModuleSetting (Cấu hình module)**: tổ chức × module × bật/tắt.
- **SubjectAccessGrant (Quyền theo đối tượng)**: khung liên kết Membership ↔ đối tượng cụ thể (trẻ) — chỉ định nghĩa cơ chế, dữ liệu do feature 002 tạo.
- **AccountRecoveryCode (Mã khôi phục tài khoản)**: mã dùng một lần cho tài khoản tên đăng nhập (C1), chỉ lưu dạng băm.
- **RecoveryRequest (Yêu cầu khôi phục C2)**: tài khoản, người xác minh, biên bản xác minh, mã đặt lại (băm), trạng thái (đã xác minh → hoàn tất / hết hạn).
- **MfaFactor (Thiết bị xác thực)**: tối đa 2 thiết bị mỗi người dùng; tên gợi nhớ; thời điểm dùng gần nhất.
- **AccountReplacement (Thay thế tài khoản)**: liên kết tư cách thành viên cũ – mới, người thực hiện, lý do (FR-013c(b)).
- **RecoveryVerification (Lần xác minh khôi phục C2)**: người xác minh, phương thức (chỉ gặp trực tiếp), loại giấy tờ đã xem (không lưu số hay ảnh).
- **SecurityNotification (Thông báo bảo mật)**: gửi cho chủ tài khoản; loại sự kiện; kênh (trong ứng dụng, email); thời điểm đã đọc.

### Data Contracts (mức khái niệm)

Chi tiết kỹ thuật (định dạng, endpoint) sẽ được chốt trong `contracts/` khi chạy `/speckit-plan`.

| Contract | Đầu vào | Đầu ra | Quy tắc |
|---|---|---|---|
| Kiểm tra quyền (dùng chung cho mọi feature) | người thực hiện, ngữ cảnh tổ chức/vai trò, hành động, tài nguyên | cho phép / từ chối + lý do nội bộ | Từ chối mặc định; ghi nhật ký khi từ chối |
| Ngữ cảnh tenant | phiên hợp lệ | tổ chức, vai trò đang làm việc, các phạm vi | Bắt buộc cho mọi thao tác dữ liệu |
| Ghi sự kiện kiểm toán (dùng chung) | loại hành động, đối tượng, trước/sau, lý do | xác nhận đã ghi | Append-only; lọc trường nhạy cảm |
| Tạo tác vụ nền (dùng chung) | loại tác vụ, khóa chống trùng, dữ liệu tối thiểu | trạng thái tác vụ | Cùng khóa → không tạo trùng |
| Lưu/tải tệp (dùng chung) | tệp, phân loại, đối tượng sở hữu | định danh tệp; liên kết tải ngắn hạn sau kiểm tra quyền | Không liên kết công khai |

### Security Requirements

- SR-1: Mọi requirement FR-021 → FR-025 có test tự động truy cập chéo tổ chức và chéo chi nhánh, chạy bắt buộc trước mỗi lần hợp nhất mã.
- SR-2: Không có tài khoản mặc định/mật khẩu mặc định trên môi trường thật; tài khoản Quản trị viên SaaS đầu tiên được tạo bằng quy trình khởi tạo một lần.
- SR-3: Phiên đăng nhập không thể bị đọc bởi mã chạy trên trang, không bị gửi kèm yêu cầu giả mạo từ trang web khác; thông báo lỗi đăng nhập chung chung.
- SR-4: Bí mật (khóa, mật khẩu hệ thống) không nằm trong mã nguồn; có quét bí mật tự động.
- SR-5: Thư viện phụ thuộc được quét lỗ hổng tự động.
- SR-6: Sự kiện bảo mật (khóa tài khoản, nhiều lần truy cập bị từ chối) được đưa vào cảnh báo cho founder.
- SR-7: Chuẩn đối chiếu cho rà soát bảo mật (NB-04) là OWASP ASVS mức 2 với các phần xác thực, phiên, kiểm soát truy cập, kiểm tra dữ liệu đầu vào, mã hóa, log và tệp.

### Test Cases (tối thiểu, chi tiết hóa ở `/speckit-tasks`)

| Mã | Loại | Kịch bản | Kết quả mong đợi |
|---|---|---|---|
| TC-01 | E2E | US1 đầy đủ: tạo tổ chức → mời → kích hoạt → đăng nhập | Vào trang Tổng quan đúng tổ chức; 3 sự kiện audit |
| TC-02 | E2E (mobile) | Giáo viên kích hoạt và đăng nhập trên khung hình điện thoại | Menu 5 mục giáo viên, bố cục không tràn ngang |
| TC-03 | Permission | Ma trận quyền R0: mọi ô × mọi vai trò | Đúng bảng; ô "—" bị từ chối |
| TC-04 | Security | Truy cập chéo tổ chức bằng định danh hợp lệ cho mọi chức năng | "Không tìm thấy" + audit |
| TC-05 | Security | Truy vấn cố ý thiếu điều kiện lọc tổ chức | Lớp bảo vệ thứ hai chỉ trả dữ liệu tổ chức hiện hành |
| TC-06 | Security | Quản lý chi nhánh gán vai trò Chủ TT / chi nhánh khác | Từ chối, audit |
| TC-07 | Integration | Vô hiệu hóa tài khoản đang đăng nhập | Phiên bị thu hồi ≤ 1 phút |
| TC-08 | Integration | Khôi phục mật khẩu với email tồn tại/không tồn tại | Phản hồi giống nhau; liên kết dùng một lần, hết hạn 30 phút |
| TC-09 | Integration | Đăng nhập sai liên tiếp | Khóa tăng dần, audit |
| TC-10 | Integration | Vô hiệu hóa chủ trung tâm cuối cùng | Bị chặn |
| TC-11 | Unit | Người giữ Chuyên gia (CN1, CN2) + Giáo viên (CN3): chọn Chuyên gia → thấy CN1+CN2, không có quyền Giáo viên ở CN3; chuyển sang Giáo viên → chỉ CN3 | Quyền hiệu lực đúng theo FR-007 |
| TC-12 | Security | Quét log và nhật ký sau toàn bộ bộ test | Không có mật khẩu/token/mã |
| TC-13 | Reliability | Sao lưu → khôi phục vào môi trường trống | Dữ liệu đầy đủ, ứng dụng chạy |
| TC-14 | Reliability | Tạo tác vụ nền trùng khóa; tác vụ lỗi tạm thời | Không trùng; thử lại thành công |
| TC-15 | UX | Trạng thái tải/rỗng/lỗi của mọi màn hình; chuẩn tương phản | Đạt; không lỗi accessibility mức nghiêm trọng |
| TC-16 | Integration | Tắt module cho tổ chức A | A bị từ chối, B không ảnh hưởng |
| TC-17 | Security | Truy cập chéo **chi nhánh** (QL CN1, CG CN1 → nhân sự, nhật ký, thông tin CN2) cho mọi chức năng | "Không tìm thấy" + audit |
| TC-18 | Security | QL chi nhánh vô hiệu hóa/đặt lại mật khẩu cho người có vai trò ở CN khác hoặc thuộc tổ chức khác | Từ chối theo FR-010a; tư cách ở tổ chức khác không bị ảnh hưởng |
| TC-19 | E2E | Lời mời hết hạn/đã dùng (US1-3); mời lại người bị vô hiệu hóa | Thông báo không lộ thông tin; kích hoạt lại tư cách cũ, không tạo bản sao |
| TC-20 | Security | QT SaaS xem danh sách tổ chức và thử mọi đường truy cập dữ liệu trong tổ chức (US1-4, FR-025) | Chỉ dữ liệu quản trị; còn lại bị từ chối + audit |
| TC-21 | E2E | Tạo chi nhánh + chỉ định quản lý (US2-1, FR-005); ngừng hoạt động chi nhánh (US2-5) | Quyền quản lý đúng phạm vi; không gán người mới vào CN ngừng hoạt động; dữ liệu giữ nguyên |
| TC-22 | E2E | Chuyển vai trò/tổ chức (US2-4, FR-019): menu và trang chủ đổi đúng 4 nhóm giao diện | Đúng menu mục 5.2–5.5 |
| TC-23 | Security | Kho tệp (FR-031): tải tệp của tổ chức/đối tượng khác; dùng lại liên kết đã hết hạn | Từ chối; liên kết hết hạn không dùng được |
| TC-24 | Security | Xuất nhật ký kiểm toán (FR-028) bởi từng vai trò | Chỉ Chủ TT (toàn tổ chức) và QL CN (CN mình) xuất được, đúng phạm vi |
| TC-25 | Reliability | Lỗi giả lập trong ứng dụng và tác vụ nền (FR-035) | Cảnh báo tới founder, không chứa dữ liệu nhạy cảm |
| TC-26 | Reliability | Triển khai phiên bản mới rồi rollback về phiên bản trước (mục 14.5); migration up → down → up | Ứng dụng chạy lại bình thường, không mất dữ liệu |
| TC-27 | E2E | Tạo tài khoản tên đăng nhập cho phụ huynh không có email → đăng nhập bằng mã kích hoạt → bắt buộc đặt mật khẩu; mã hết hạn sau 72 giờ; dùng lại mã bị từ chối | Đúng FR-011 |
| TC-28 | Security | Quản lý chi nhánh/Chủ TT chưa có MFA cố dùng quyền quản trị; người không bắt buộc tự bật/tắt MFA (tắt cần xác thực lại) | Bị chặn tới khi thiết lập MFA; đúng FR-014 |
| TC-29 | Integration | Hết hạn phiên theo từng vai trò (đồng hồ giả lập), người nhiều vai trò, trần thời hạn tuyệt đối; thu hồi khi đổi/đặt lại mật khẩu, đặt lại MFA, khóa do sai mật khẩu | Đúng bảng FR-017 |
| TC-30 | Security | Tác vụ nền và xuất dữ liệu chạy trong ngữ cảnh tổ chức A không đọc được dữ liệu/tệp tổ chức B; log không chứa dữ liệu nhạy cảm (FR-021a) | Đạt |
| TC-31 | Integration | Chủ TT xuất dữ liệu quản trị CSV/XLSX (FR-039); vai trò khác bị từ chối | Tệp đúng định dạng, chỉ dữ liệu tổ chức mình, không có bí mật, có audit |
| TC-32 | Integration | Đăng nhập từ thiết bị mới (FR-016a) | Thông báo trong ứng dụng + email (nếu có) không chứa dữ liệu nhạy cảm |
| TC-33 | Integration | Tài khoản đặc quyền/nhiều tổ chức: thiếu ≥ 2 phương thức khôi phục → bị nhắc, vai trò quản trị bị chặn dùng quyền quản trị; C2 với tài khoản nhiều tổ chức hoặc có vai trò quản trị bị từ chối; QT SaaS không có chức năng đặt lại; thay thế tài khoản: session cũ bị thu hồi, tài khoản mới **không** tự nhận vai trò cũ, vai trò Chủ TT chỉ do Chủ TT khác gán, người thực hiện ≠ chủ tài khoản, audit giữ liên kết cũ – mới; tổ chức chỉ có 1 Chủ TT không có chuyển quyền; không có endpoint C3 | Đúng FR-013c, FR-010a, FR-020, FR-025 |
| TC-34 | Integration | Quản lý tạo mã đặt lại C2 cho tài khoản tên đăng nhập (US4-2) | Mã một lần, 24 giờ, thu hồi mọi phiên cũ sau khi đặt lại, có audit |
| TC-35 | E2E | Xem danh sách phiên, đăng xuất một phiên và tất cả phiên khác (US4-4, FR-016) | Phiên bị thu hồi mất quyền ngay ở thao tác tiếp theo |
| TC-36 | Integration | Nhật ký kiểm toán: xem/lọc theo thời gian, người, hành động, chi nhánh; không có chức năng sửa/xóa; QL CN chỉ thấy CN mình (US5-1..3, FR-026–FR-028) | Đủ trường FR-027; mọi thử sửa/xóa thất bại |
| TC-37 | E2E | Chủ TT cập nhật thông tin tổ chức (US6-1, FR-002) | Hiển thị ngay, audit có trước/sau |
| TC-38 | Unit | Quy tắc mật khẩu (FR-012): độ dài, danh sách phổ biến, trùng tên đăng nhập/email | Chấp nhận/từ chối đúng |
| TC-39 | Security | Định danh trả ra ngoài không tuần tự (FR-024); quét URL, thông báo lỗi và dữ liệu gửi giám sát lỗi không chứa dữ liệu nhạy cảm (FR-032) | Đạt |
| TC-40 | Integration | Seed dữ liệu giả lập (FR-038): tạo đủ 2 tổ chức có cờ giả lập; từ chối chạy ở môi trường production | Đạt |
| TC-41 | Unit | Cơ chế quyền theo đối tượng (FR-008) với nguồn quyền giả lập: giáo viên chỉ truy cập đối tượng được phân công | Đạt |
| TC-42 | Security | Ngữ cảnh tenant **thiếu**: request không có tổ chức đang chọn; tác vụ nền thiếu định danh tổ chức; truy vấn DB không đặt ngữ cảnh | Từ chối; DB trả 0 dòng; tác vụ thất bại an toàn và cảnh báo |
| TC-43 | Security | Ngữ cảnh tenant **sai**: tổ chức không còn membership hoạt động; tổ chức bị tạm ngừng; vai trò đã thu hồi; tác vụ nền cho tổ chức đã tạm ngừng | Từ chối, yêu cầu chọn lại ngữ cảnh; audit |
| TC-44 | Security | Ngữ cảnh tenant **giả mạo**: client gửi định danh tổ chức khác trong header/body/URL; payload tác vụ nền bị sửa định danh tổ chức hoặc người tạo không có quyền ở tổ chức đó; thử chèn giá trị ngữ cảnh qua tham số | Bị bỏ qua hoặc từ chối; không lộ dữ liệu; audit |
| TC-45 | Security | Kiểm tra tự động danh mục DB (FR-022a): role ứng dụng/tác vụ nền không có BYPASSRLS, không sở hữu bảng; mọi bảng tenant bật RLS + FORCE và có policy | Đạt trên mọi bảng |
| TC-46 | Security | Phụ huynh có vai trò nhưng chưa có quan hệ giám hộ xác minh (FR-008a) dùng cơ chế quyền theo đối tượng giả lập | Không truy cập được đối tượng nào; thu hồi có hiệu lực ngay; có audit |
| TC-47 | Integration | Khôi phục C1: email; mã khôi phục tài khoản (dùng một lần, nhắc khi ≤ 2 mã); mã khôi phục MFA; thiết bị xác thực thứ hai (tối đa 2) | Đúng FR-013a; thu hồi phiên; thông báo bảo mật |
| TC-48 | Integration | Khôi phục C2: chỉ tài khoản một tổ chức, không giữ vai trò bắt buộc MFA; xác minh trực tiếp; biên bản không chứa số hay bản sao giấy tờ; mã 24 giờ | Đúng FR-013b, FR-013d |
| TC-49 | Integration | Thông báo bảo mật cho từng sự kiện FR-016b | Có thông báo trong ứng dụng (+ email nếu có); không chứa bí mật |
| TC-50 | Security | Giới hạn tần suất và chống dò cho từng dòng bảng FR-018; mô phỏng khóa tài khoản từ nhiều nguồn | Đúng ngưỡng; chủ tài khoản vẫn vào được từ thiết bị đã biết hoặc mở khóa qua email |
| TC-51 | Integration | Phiên theo bảng FR-017 (cả "ghi nhớ thiết bị"); access token 15 phút; refresh token dùng một lần, xoay vòng; dùng lại refresh token → thu hồi session; vai trò không cho phép "ghi nhớ"; không token nào đọc được bằng JavaScript hay nằm trong localStorage/sessionStorage/IndexedDB | Đúng FR-017; dùng lại token → thu hồi phiên |
| TC-52 | Security | Liên kết tải hết hạn sau 5 phút; tệp xuất chỉ người yêu cầu tải được và hết hạn sau 24 giờ; tệp xuất CSV có giá trị bắt đầu bằng `=` | Đúng FR-031, FR-039 |
| TC-53 | Security | Tải lên tệp giả mạo định dạng, SVG, quá kích thước, ảnh có metadata | Bị từ chối hoặc metadata bị loại bỏ (FR-031a) |
| TC-54 | Security | Sửa trực tiếp một bản ghi nhật ký trong DB bằng role vận hành | Kiểm tra toàn vẹn phát hiện và cảnh báo (FR-028a) |
| TC-55 | Reliability | Diễn tập khôi phục đo RTO; diễn tập phản ứng sự cố (tabletop) theo runbook | RTO ≤ 4 giờ; biên bản diễn tập (FR-033, FR-035a) |
| TC-56 | Security | Quét bí mật trong repository và image; quét lỗ hổng thư viện; kiểm tra header bảo mật | Không có bí mật; không có lỗ hổng quá hạn xử lý (FR-035b, FR-035c) |
| TC-57 | Security | Request thay đổi dữ liệu thiếu token CSRF, sai `Origin`, hoặc gửi từ trang khác | Bị từ chối (SR-3, TH-09) |
| TC-58 | Security | Payload tác vụ nền bị sửa tổ chức/người tạo (kể cả đổi sang tổ chức khác mà người tạo cũng là thành viên), thiếu người tạo, chữ ký sai | Tác vụ thất bại an toàn, không xử lý dữ liệu, cảnh báo (FR-022b) |
| TC-59 | Security | Gọi chức năng nền tảng bằng phiên đang ở ngữ cảnh tổ chức | Bị từ chối; chỉ phiên ở ngữ cảnh nền tảng được phép (FR-025a) |

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Một chủ trung tâm mới đi từ lời mời đến trang Tổng quan trong dưới 3 phút mà không cần hỗ trợ.
- **SC-002**: Thiết lập đủ 7 chi nhánh và mời toàn bộ nhân sự cấp quản lý của tổ chức thử nghiệm trong một buổi làm việc (dưới 2 giờ).
- **SC-003**: 100% kịch bản truy cập chéo tổ chức/chi nhánh trong bộ kiểm thử bị từ chối; 0 sự cố rò rỉ dữ liệu giữa tổ chức.
- **SC-004**: Tài khoản bị vô hiệu hóa mất quyền truy cập trên mọi thiết bị trong vòng 1 phút.
- **SC-005**: 100% hành động trong danh sách FR-026 xuất hiện trong nhật ký với đủ trường FR-027.
- **SC-006**: ≥ 90% người dùng thử (giáo viên, quản lý) đăng nhập lần đầu thành công không cần hỗ trợ.
- **SC-007**: Trang đăng nhập và trang chủ vai trò hiển thị dùng được trong dưới 3 giây trên điện thoại Android tầm trung với mạng 4G thông thường.
- **SC-008**: Khôi phục từ bản sao lưu thành công trong lần thử định kỳ, với dữ liệu mất tối đa 15 phút.
- **SC-009**: ≥ 90% trường hợp quên mật khẩu/mất MFA trong pilot được giải quyết bằng tự phục vụ (C1), không cần ai hỗ trợ.
- **SC-010**: 100% kịch bản ngữ cảnh tenant thiếu, sai, giả mạo (TC-42 → TC-44) bị từ chối; kiểm tra danh mục DB (TC-45) đạt trên 100% bảng tenant.

## Dependencies

- Không phụ thuộc feature nào khác (feature đầu tiên).
- Được dùng bởi: tất cả feature sau (ngữ cảnh tenant, kiểm tra quyền, nhật ký, tác vụ nền, kho tệp, khung giao diện).
- Phụ thuộc bên ngoài: dịch vụ gửi email giao dịch (lời mời, khôi phục mật khẩu); hạ tầng lưu trữ — theo quyết định D-04, D-05.
- Quyết định đã có trước `/speckit-plan`: D-04 (TypeScript), D-05 (ưu tiên cloud Việt Nam, chờ đánh giá pháp lý), D-11, D-16, D-17 — đã duyệt 2026-12-01.
- Luồng dữ liệu ra khỏi hệ thống của 001: email giao dịch (lời mời, khôi phục, thông báo bảo mật — không chứa dữ liệu trẻ) và giám sát lỗi (đã lọc). Cả hai được đánh giá trong `docs/legal/data-residency-assessment.md` (dòng 5, 6).
- **Điều kiện trước `/speckit-implement`:** founder duyệt cổng G1 của checklist bảo mật và phê chuẩn Hiến chương v1.2.0 (D-23). D-15, D-17c, D-24 đã duyệt. D-24a (bắt buộc ≥ 2 Chủ TT) chưa duyệt nhưng không chặn: triển khai dạng cấu hình.
- Cần chuyên gia/luật sư: nội dung thông báo xử lý dữ liệu (FR-036a), mẫu biên bản xác minh danh tính (FR-013b/c), thời hạn thông báo sự cố (FR-035a), thời hạn lưu nhật ký và log — NB-03; rà soát bảo mật — NB-04.

## Out of Scope (thuộc feature khác)

- Dữ liệu trẻ, người giám hộ, phân công trẻ cụ thể → 002.
- Quy trình xác minh quan hệ giám hộ và cấp quyền xem trẻ cho phụ huynh → 002 (001 chỉ cung cấp cơ chế mặc định từ chối, FR-008a).
- Tách biệt tenant cho xử lý AI, RAG/vector search → 006, 010; cache → feature đầu tiên dùng cache.
- Liên kết tài khoản phụ huynh với trẻ → 002/009.
- Tự đăng ký tổ chức, gói dịch vụ, thanh toán SaaS, quyền hỗ trợ đọc dữ liệu có thời hạn của QT SaaS (D-06) → 013.
- Cấu hình chính sách lưu trữ dữ liệu → 014.
- Đăng nhập bằng mạng xã hội/Zalo, đăng nhập một lần doanh nghiệp (SSO) → xem xét sau R3.
- Hồ sơ nhân sự, lịch làm việc → 011.

## Definition of Done

1. Spec đã được founder duyệt (gồm D-17c, D-24); cổng G1 của checklist bảo mật và Hiến chương v1.2.0 đã được duyệt trước khi triển khai.
2. Mọi acceptance scenario US1–US7 được triển khai và có test tương ứng.
3. TC-01 → TC-59 đã **thực sự chạy** và đạt; kết quả ghi trong báo cáo hoàn thành.
4. Ma trận quyền R0 đã được kiểm tra đủ ô.
5. Trường hợp lỗi và edge cases đã xử lý.
6. Giao diện responsive (điện thoại 360 px → máy tính).
7. Toàn vẹn dữ liệu: không thể tạo tổ chức không có chủ sở hữu, không có vai trò mồ côi.
8. Tài liệu cập nhật: kiến trúc, contracts, runbook sao lưu/khôi phục, hướng dẫn khởi tạo.
9. Giới hạn và vấn đề còn tồn tại được ghi nhận.
10. Demo luồng US1–US3 bằng dữ liệu giả lập cho founder.

## Câu hỏi làm rõ

Không còn marker `[NEEDS CLARIFICATION]`. D-17c và D-24 đã duyệt (2026-12-02). C3 chưa kích hoạt trong pilot theo FR-013c.

## Assumptions

- 7 chi nhánh thử nghiệm thuộc **một** tổ chức (cần xác nhận — Q-11); hệ thống vẫn hỗ trợ nhiều tổ chức ngay từ đầu.
- Một danh tính người dùng có thể thuộc nhiều tổ chức (Q-10); giao diện chọn tổ chức chỉ xuất hiện khi người dùng có > 1 tổ chức.
- Tạo tổ chức do Quản trị viên SaaS thực hiện thủ công trong R0–R4; tự đăng ký ở 013.
- Email giao dịch không chứa dữ liệu trẻ, chỉ chứa liên kết và thông tin tài khoản.
- Múi giờ mặc định Asia/Ho_Chi_Minh; ngôn ngữ giao diện duy nhất ở MVP là tiếng Việt.
- Thời gian lưu nhật ký kiểm toán: tối thiểu 2 năm (sẽ chốt cùng chính sách lưu trữ ở 014 và ý kiến pháp lý).
- Định danh "vị trí ước lượng" của phiên chỉ ở mức quốc gia/thành phố hoặc không hiển thị nếu cần thêm dịch vụ bên ngoài.
