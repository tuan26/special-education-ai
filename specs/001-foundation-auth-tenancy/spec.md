# Feature Specification: Nền tảng xác thực, tổ chức và tách biệt tenant

**Feature Branch**: `001-foundation-auth-tenancy`

**Created**: 2026-12-01

**Status**: Draft — đã làm rõ (Clarifications 2026-12-01); chờ founder duyệt plan và checklist bảo mật trước khi triển khai

**Release**: R0 — Nền tảng

**Input**: Master Requirements v2.0 — EPIC 01 (MR FR-001, FR-002, FR-003), EPIC 12 (MR FR-110, FR-111, FR-114, FR-115), mục 3 (vai trò R1–R7), mục 5 (giao diện theo vai trò), mục 8.4 (feature 001-foundation-auth-tenancy).

> **Quy ước mã:** `FR-0xx` trong tài liệu này là mã yêu cầu **cục bộ của spec 001**. Mã của Master
> Requirements được ghi là `MR FR-0xx`.

## Clarifications

### Session 2026-12-01 (founder)

- Q: Định danh đăng nhập? → A: Người có email đăng nhập bằng email. Giáo viên hoặc phụ huynh không có email được quản lý cấp **tên đăng nhập** và mật khẩu ban đầu; có cơ chế đặt lại mật khẩu an toàn; không bắt phụ huynh tạo email mới chỉ để xem báo cáo. (D-11)
- Q: Vai trò nào bắt buộc xác thực hai lớp (MFA)? → A: Bắt buộc với Quản trị viên SaaS, Chủ trung tâm và **mọi người có quyền quản trị dữ liệu hoặc phân quyền người dùng** (ở R0 gồm Quản lý chi nhánh). Giáo viên, chuyên gia, phụ huynh không bắt buộc ở giai đoạn đầu nhưng phải có biện pháp bảo vệ tài khoản và được hỗ trợ tự bật MFA. (D-16)
- Q: Thời hạn phiên? → A: Hết hạn khi không hoạt động: Giáo viên, Chuyên gia 7 ngày; Phụ huynh 14 ngày; Chủ trung tâm và các vai trò quản trị 12 giờ. Thời hạn tuyệt đối cấu hình được; thu hồi phiên khi đổi mật khẩu hoặc phát hiện rủi ro. (D-17)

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
2. **Given** người dùng không có địa chỉ khôi phục, **When** quên mật khẩu, **Then** quản lý có thẩm quyền tạo mã đặt lại dùng một lần cho người đó; sự kiện được ghi nhật ký.
3. **Given** quản lý có thẩm quyền (FR-010a) vô hiệu hóa một tài khoản, **When** tài khoản đó đang đăng nhập trên điện thoại, **Then** mọi phiên bị thu hồi, thao tác tiếp theo bị từ chối và người dùng được đưa về màn hình đăng nhập với thông báo phù hợp.
4. **Given** người dùng đã đăng nhập, **When** mở "Phiên đăng nhập", **Then** thấy danh sách thiết bị/phiên (loại thiết bị, thời điểm hoạt động gần nhất, vị trí ước lượng không chính xác) và có thể đăng xuất từng phiên hoặc tất cả phiên khác.
5. **Given** vai trò bắt buộc xác thực hai lớp, **When** đăng nhập lần đầu, **Then** phải thiết lập yếu tố thứ hai và nhận mã khôi phục dự phòng trước khi vào hệ thống.
6. **Given** đăng nhập sai liên tiếp quá ngưỡng, **When** tiếp tục thử, **Then** tài khoản bị tạm khóa theo thời gian tăng dần, người dùng thấy thông báo chung, và sự kiện được ghi nhật ký.
7. **Given** giáo viên không hoạt động quá 7 ngày (phụ huynh 14 ngày, vai trò quản trị 12 giờ), **When** mở ứng dụng, **Then** phải đăng nhập lại; bản nháp chưa đồng bộ trên thiết bị (feature sau) không bị mất.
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
- **FR-009**: Hệ thống PHẢI thực thi ma trận quyền mặc định ở mục "Ma trận quyền R0" và PHẢI kiểm tra quyền ở hệ thống cho mọi thao tác.
- **FR-010**: Người gán vai trò chỉ được gán vai trò và phạm vi không vượt quá quyền của chính mình (không leo thang đặc quyền).
- **FR-010a**: Quản lý chi nhánh chỉ được vô hiệu hóa, đổi vai trò, hoặc tạo mã đặt lại mật khẩu cho một người khi **mọi** vai trò của người đó trong tổ chức nằm trọn trong chi nhánh của quản lý và người đó không giữ vai trò quản lý. Vô hiệu hóa chỉ tác động tới tư cách thành viên trong tổ chức hiện hành, không tác động tới tổ chức khác. Chủ trung tâm được thực hiện các thao tác này với mọi người trong tổ chức mình, trừ thao tác ảnh hưởng tới danh tính dùng chung (đặt lại mật khẩu, đặt lại MFA). Thao tác đó chỉ được làm khi tài khoản **chỉ thuộc duy nhất tổ chức hiện hành**. Mã đặt lại mật khẩu do người khác tạo chỉ áp dụng cho tài khoản không có địa chỉ khôi phục. Tài khoản thuộc nhiều tổ chức, hoặc là Chủ trung tâm, được đặt lại mật khẩu/MFA bởi **Quản trị viên SaaS** sau khi xác minh danh tính theo quy trình hỗ trợ (đối chiếu với một Chủ trung tâm khác hoặc giấy tờ); QT SaaS không nhận được quyền đọc dữ liệu tổ chức qua thao tác này, và mọi lần đặt lại đều ghi nhật ký.
- **FR-011**: Hệ thống PHẢI hỗ trợ hai loại định danh đăng nhập (D-11):
  - **Email**: người dùng được mời qua email bằng lời mời có hạn 7 ngày, dùng một lần; kích hoạt bằng cách tự đặt mật khẩu.
  - **Tên đăng nhập do quản lý cấp** (cho giáo viên, phụ huynh không có email): người có thẩm quyền tạo tài khoản với tên đăng nhập duy nhất trên toàn hệ thống và **mã kích hoạt dùng một lần** (hết hạn sau 72 giờ, trao trực tiếp cho người dùng); lần đăng nhập đầu tiên người dùng PHẢI tự đặt mật khẩu mới. Hệ thống KHÔNG lưu hoặc hiển thị lại mật khẩu của người dùng cho bất kỳ ai.
  - Hệ thống KHÔNG ĐƯỢC yêu cầu phụ huynh tạo email mới để sử dụng. Người dùng tên đăng nhập có thể bổ sung email sau để tự khôi phục mật khẩu.
- **FR-012**: Mật khẩu PHẢI dài tối thiểu 10 ký tự, bị từ chối nếu nằm trong danh sách mật khẩu phổ biến/đã lộ; KHÔNG áp đặt quy tắc ký tự phức tạp; chỉ lưu dưới dạng băm một chiều bằng thuật toán chuyên dụng cho mật khẩu, không thể khôi phục lại mật khẩu gốc.
- **FR-013**: Hệ thống PHẢI hỗ trợ khôi phục mật khẩu tự phục vụ qua email (liên kết một lần, hết hạn 30 phút) và khôi phục do người có thẩm quyền hỗ trợ cho tài khoản tên đăng nhập (mã đặt lại một lần, hết hạn 72 giờ, theo điều kiện FR-010a); phản hồi không tiết lộ tài khoản có tồn tại hay không. Mọi lần đặt lại mật khẩu PHẢI thu hồi mọi phiên hiện có của tài khoản và được ghi nhật ký.
- **FR-014**: Hệ thống PHẢI hỗ trợ xác thực hai lớp bằng ứng dụng tạo mã xác thực theo chuẩn mở (dùng được với các ứng dụng xác thực phổ biến, không phụ thuộc SMS) và mã khôi phục dự phòng (D-16):
  - **Bắt buộc** với Quản trị viên SaaS, Chủ trung tâm, và mọi vai trò có quyền phân quyền người dùng hoặc quản trị/xuất dữ liệu hàng loạt (ở R0: Quản lý chi nhánh). Người được gán một vai trò như vậy PHẢI thiết lập MFA trước khi dùng được quyền đó.
  - **Tùy chọn** với Giáo viên, Chuyên gia, Phụ huynh, Hành chính/Kế toán; người dùng tự bật được trong trang Cá nhân.
  - Biện pháp bảo vệ cho tài khoản không bật MFA: kiểm tra mật khẩu đã lộ (FR-012), giới hạn tần suất và khóa tăng dần (FR-018), thông báo đăng nhập từ thiết bị mới (FR-016a), thu hồi phiên khi có rủi ro (FR-017).
  - Mất thiết bị MFA: dùng mã khôi phục; nếu mất cả mã khôi phục, người có thẩm quyền cao hơn đặt lại MFA sau khi xác minh danh tính, có ghi nhật ký.
- **FR-015**: Quản lý có thẩm quyền PHẢI vô hiệu hóa/kích hoạt lại được tư cách thành viên; vô hiệu hóa PHẢI thu hồi mọi phiên của người đó trong vòng 1 phút.
- **FR-016**: Người dùng PHẢI xem được các phiên đăng nhập của mình và đăng xuất từng phiên hoặc tất cả phiên khác; đổi mật khẩu PHẢI thu hồi mọi phiên khác.
- **FR-016a**: Khi đăng nhập từ thiết bị/trình duyệt chưa từng dùng, hệ thống PHẢI tạo thông báo trong ứng dụng và (nếu có email) gửi email cảnh báo không chứa dữ liệu nhạy cảm, kèm hướng dẫn thu hồi phiên.
- **FR-017**: Phiên PHẢI hết hạn theo thời gian không hoạt động (D-17):

  | Vai trò | Hết hạn khi không hoạt động | Thời hạn tuyệt đối mặc định (cấu hình được theo tổ chức, không vượt trần) |
  |---|---|---|
  | Giáo viên, Chuyên gia | 7 ngày | 30 ngày (trần 30 ngày) |
  | Phụ huynh | 14 ngày | 30 ngày (trần 60 ngày) |
  | Hành chính/Kế toán | 7 ngày *(áp tạm, chờ D-17b)* | 30 ngày (trần 30 ngày) |
  | Chủ trung tâm, Quản lý chi nhánh, Quản trị viên SaaS | 12 giờ | 7 ngày (trần 7 ngày) |

  Người giữ nhiều vai trò áp thời hạn **ngắn nhất** trong các vai trò của họ ở tổ chức đang chọn. Phiên PHẢI bị thu hồi khi: đổi hoặc đặt lại mật khẩu (trừ phiên đang thực hiện đổi), vô hiệu hóa tài khoản, thu hồi vai trò quản trị, đặt lại MFA, hoặc phát hiện rủi ro (khóa tài khoản do đăng nhập sai, người dùng báo mất thiết bị). Thao tác nhạy cảm (đổi mật khẩu, thay đổi vai trò, tắt MFA, xuất dữ liệu) PHẢI yêu cầu xác thực lại nếu lần xác thực gần nhất đã quá 15 phút.
- **FR-018**: Hệ thống PHẢI giới hạn tần suất đăng nhập, khôi phục mật khẩu và gửi lời mời; khóa tạm theo thời gian tăng dần sau nhiều lần đăng nhập sai.
- **FR-019**: Người dùng nhiều vai trò hoặc nhiều tổ chức PHẢI chọn/chuyển được tổ chức và vai trò đang làm việc; mọi thao tác chỉ áp dụng trong ngữ cảnh đang chọn.
- **FR-020**: Mỗi tổ chức PHẢI luôn có ít nhất một Chủ trung tâm đang hoạt động.

**Tách biệt tenant (MR FR-110, Hiến chương VI)**

- **FR-021**: Mọi dữ liệu thuộc tổ chức PHẢI gắn với đúng một tổ chức; mọi truy xuất PHẢI giới hạn theo tổ chức trong ngữ cảnh hiện hành.
- **FR-021a**: Tách biệt tenant PHẢI áp dụng cho **mọi kênh**, không chỉ giao diện: (a) tác vụ nền mang ngữ cảnh tổ chức và chạy dưới cùng lớp bảo vệ dữ liệu như yêu cầu người dùng; (b) tệp được lưu tách theo tổ chức và chỉ tải được qua kiểm tra quyền; (c) log kỹ thuật và nhật ký kiểm toán gắn tổ chức, không chứa dữ liệu nhạy cảm, và người dùng một tổ chức không xem được log/nhật ký tổ chức khác; (d) dữ liệu xuất chỉ chứa dữ liệu của tổ chức người yêu cầu; (e) bộ nhớ đệm (nếu có) không dùng chung giữa tổ chức.
- **FR-022**: Hệ thống PHẢI có lớp bảo vệ thứ hai ở tầng lưu trữ dữ liệu, độc lập với logic ứng dụng, ngăn trả về dữ liệu tổ chức khác ngay cả khi truy vấn thiếu điều kiện lọc.
- **FR-023**: Truy cập tới tài nguyên ngoài phạm vi PHẢI trả về kết quả "không tìm thấy" không phân biệt được với tài nguyên không tồn tại, và PHẢI được ghi nhật ký.
- **FR-024**: Định danh tài nguyên hiển thị ra ngoài PHẢI không đoán được (không tuần tự).
- **FR-025**: Quản trị viên SaaS KHÔNG ĐƯỢC có quyền đọc dữ liệu nghiệp vụ trong tổ chức (hồ sơ trẻ và mọi dữ liệu chuyên môn) theo mặc định; chỉ truy cập dữ liệu quản trị (tổ chức, trạng thái, số lượng, cấu hình module).

**Nhật ký kiểm toán (MR FR-114)**

- **FR-026**: Hệ thống PHẢI ghi nhật ký append-only cho: đăng nhập thành công/thất bại, khóa tài khoản, khôi phục mật khẩu, bật/tắt xác thực hai lớp, mời/kích hoạt/vô hiệu hóa, gán/thu hồi vai trò và phạm vi, tạo/sửa/ngừng tổ chức và chi nhánh, bật/tắt module, truy cập bị từ chối.
- **FR-027**: Mỗi bản ghi nhật ký PHẢI có: thời điểm, tổ chức, người thực hiện (hoặc "hệ thống"), hành động, loại và định danh đối tượng, kết quả, giá trị trước/sau với thay đổi cấu hình/quyền, lý do (nếu có), thông tin thiết bị/mạng ở mức cần thiết.
- **FR-028**: Chủ trung tâm PHẢI xem, lọc (theo thời gian, người, loại hành động, chi nhánh) và xuất nhật ký của tổ chức; Quản lý chi nhánh xem nhật ký thuộc chi nhánh mình. Không ai sửa/xóa được nhật ký qua sản phẩm.
- **FR-029**: Nhật ký và log kỹ thuật KHÔNG ĐƯỢC chứa mật khẩu, mã, token, mã khôi phục hoặc dữ liệu nhạy cảm của trẻ.

**Bảo vệ dữ liệu và độ tin cậy (MR FR-111, FR-115)**

- **FR-030**: Mọi kết nối PHẢI được mã hóa khi truyền tải; dữ liệu lưu trữ, bản sao lưu và tệp PHẢI được mã hóa khi lưu trữ.
- **FR-031**: Hệ thống PHẢI cung cấp kho tệp dùng chung cho các feature sau, trong đó mọi lượt tải tệp đều qua kiểm tra quyền và liên kết tải có thời hạn ngắn; không có liên kết công khai vĩnh viễn.
- **FR-032**: Dữ liệu nhạy cảm KHÔNG ĐƯỢC xuất hiện trong địa chỉ trang (URL), thông báo lỗi hiển thị cho người dùng, hay dịch vụ giám sát bên ngoài.
- **FR-033**: Hệ thống PHẢI sao lưu tự động hằng ngày và hỗ trợ khôi phục theo thời điểm; quy trình khôi phục PHẢI được thử thành công trước khi chạy pilot.
- **FR-034**: Hệ thống PHẢI cung cấp hạ tầng xử lý tác vụ nền dùng chung có thử lại, lưu trạng thái, chống xử lý trùng (idempotency) cho các feature sau.
- **FR-035**: Hệ thống PHẢI giám sát lỗi ứng dụng và tác vụ nền, cảnh báo cho founder khi tỷ lệ lỗi tăng bất thường.

**Giao diện (Master Req. mục 5)**

- **FR-036**: Giao diện PHẢI bằng tiếng Việt, responsive trên điện thoại và máy tính, có thể cài như ứng dụng trên màn hình chính điện thoại; mỗi vai trò có menu và trang chủ riêng theo mục 5.2–5.5 Master Requirements.
- **FR-037**: Mọi màn hình của feature PHẢI có trạng thái đang tải, rỗng, lỗi; thao tác vô hiệu hóa/thu hồi quyền PHẢI có bước xác nhận nêu rõ hậu quả.
- **FR-038**: Hệ thống PHẢI có bộ dữ liệu giả lập (2 tổ chức, nhiều chi nhánh, đủ vai trò) được đánh dấu rõ là giả lập, dùng cho demo và kiểm thử.
- **FR-039**: Chủ trung tâm PHẢI xuất được dữ liệu quản trị của tổ chức (thông tin tổ chức, chi nhánh, danh sách nhân sự, vai trò và phạm vi, nhật ký kiểm toán) ở định dạng phổ biến (CSV và XLSX); thao tác xuất yêu cầu xác thực lại, được ghi nhật ký và không bao gồm mật khẩu, mã hay token. Các feature sau PHẢI bổ sung dữ liệu của mình vào chức năng xuất theo nguyên tắc chung (Hiến chương — Khả năng xuất dữ liệu).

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
| Tạo mã đặt lại mật khẩu cho người khác | Chủ TT, tài khoản nhiều tổ chức (sau xác minh) | ✔ nếu tài khoản chỉ thuộc tổ chức mình | chỉ khi thỏa FR-010a | — | — | — | — |
| Đặt lại MFA cho người khác (FR-014) | Chủ TT, tài khoản nhiều tổ chức (sau xác minh) | ✔ nếu tài khoản chỉ thuộc tổ chức mình | chỉ khi thỏa FR-010a | — | — | — | — |
| Xem danh sách nhân sự | — | toàn tổ chức | CN mình | CN được cấp | — | — | CN được cấp |
| Xem nhật ký kiểm toán | sự kiện cấp nền tảng | toàn tổ chức | CN mình | — | — | — | — |
| Quản lý phiên của chính mình | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Đọc dữ liệu trẻ (feature 002+) | **không** | theo spec 002 | theo spec 002 | được phân công / CN được cấp | được phân công | con mình | trường hành chính |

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
| TC-33 | Integration | QT SaaS đặt lại mật khẩu/MFA cho tài khoản thuộc nhiều tổ chức hoặc Chủ TT sau xác minh; Chủ TT thử đặt lại tài khoản thuộc nhiều tổ chức | QT SaaS thực hiện được và có audit, không nhận quyền đọc dữ liệu tổ chức; Chủ TT bị từ chối |
| TC-34 | Integration | Quản lý tạo mã đặt lại cho tài khoản tên đăng nhập (US4-2) | Mã một lần, 72 giờ, thu hồi mọi phiên cũ sau khi đặt lại, có audit |
| TC-35 | E2E | Xem danh sách phiên, đăng xuất một phiên và tất cả phiên khác (US4-4, FR-016) | Phiên bị thu hồi mất quyền ngay ở thao tác tiếp theo |
| TC-36 | Integration | Nhật ký kiểm toán: xem/lọc theo thời gian, người, hành động, chi nhánh; không có chức năng sửa/xóa; QL CN chỉ thấy CN mình (US5-1..3, FR-026–FR-028) | Đủ trường FR-027; mọi thử sửa/xóa thất bại |
| TC-37 | E2E | Chủ TT cập nhật thông tin tổ chức (US6-1, FR-002) | Hiển thị ngay, audit có trước/sau |
| TC-38 | Unit | Quy tắc mật khẩu (FR-012): độ dài, danh sách phổ biến, trùng tên đăng nhập/email | Chấp nhận/từ chối đúng |
| TC-39 | Security | Định danh trả ra ngoài không tuần tự (FR-024); quét URL, thông báo lỗi và dữ liệu gửi giám sát lỗi không chứa dữ liệu nhạy cảm (FR-032) | Đạt |
| TC-40 | Integration | Seed dữ liệu giả lập (FR-038): tạo đủ 2 tổ chức có cờ giả lập; từ chối chạy ở môi trường production | Đạt |
| TC-41 | Unit | Cơ chế quyền theo đối tượng (FR-008) với nguồn quyền giả lập: giáo viên chỉ truy cập đối tượng được phân công | Đạt |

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

## Dependencies

- Không phụ thuộc feature nào khác (feature đầu tiên).
- Được dùng bởi: tất cả feature sau (ngữ cảnh tenant, kiểm tra quyền, nhật ký, tác vụ nền, kho tệp, khung giao diện).
- Phụ thuộc bên ngoài: dịch vụ gửi email giao dịch (lời mời, khôi phục mật khẩu); hạ tầng lưu trữ — theo quyết định D-04, D-05.
- Quyết định đã có trước `/speckit-plan`: D-04 (TypeScript), D-05 (ưu tiên cloud Việt Nam, chờ đánh giá pháp lý), D-11, D-16, D-17 — đã duyệt 2026-12-01.

## Out of Scope (thuộc feature khác)

- Dữ liệu trẻ, người giám hộ, phân công trẻ cụ thể → 002.
- Liên kết tài khoản phụ huynh với trẻ → 002/009.
- Tự đăng ký tổ chức, gói dịch vụ, thanh toán SaaS, quyền hỗ trợ có thời hạn của QT SaaS → 013.
- Cấu hình chính sách lưu trữ dữ liệu → 014.
- Đăng nhập bằng mạng xã hội/Zalo, đăng nhập một lần doanh nghiệp (SSO) → xem xét sau R3.
- Hồ sơ nhân sự, lịch làm việc → 011.

## Definition of Done

1. Spec đã được founder duyệt (3 câu hỏi làm rõ đã trả lời 2026-12-01); plan và checklist bảo mật đã được founder duyệt trước khi triển khai.
2. Mọi acceptance scenario US1–US6 được triển khai và có test tương ứng.
3. TC-01 → TC-41 đã **thực sự chạy** và đạt; kết quả ghi trong báo cáo hoàn thành.
4. Ma trận quyền R0 đã được kiểm tra đủ ô.
5. Trường hợp lỗi và edge cases đã xử lý.
6. Giao diện responsive (điện thoại 360 px → máy tính).
7. Toàn vẹn dữ liệu: không thể tạo tổ chức không có chủ sở hữu, không có vai trò mồ côi.
8. Tài liệu cập nhật: kiến trúc, contracts, runbook sao lưu/khôi phục, hướng dẫn khởi tạo.
9. Giới hạn và vấn đề còn tồn tại được ghi nhận.
10. Demo luồng US1–US3 bằng dữ liệu giả lập cho founder.

## Câu hỏi làm rõ

Đã giải quyết toàn bộ — xem mục Clarifications (D-11, D-16, D-17 đã được founder duyệt ngày 2026-12-01).

## Assumptions

- 7 chi nhánh thử nghiệm thuộc **một** tổ chức (cần xác nhận — Q-11); hệ thống vẫn hỗ trợ nhiều tổ chức ngay từ đầu.
- Một danh tính người dùng có thể thuộc nhiều tổ chức (Q-10); giao diện chọn tổ chức chỉ xuất hiện khi người dùng có > 1 tổ chức.
- Tạo tổ chức do Quản trị viên SaaS thực hiện thủ công trong R0–R4; tự đăng ký ở 013.
- Email giao dịch không chứa dữ liệu trẻ, chỉ chứa liên kết và thông tin tài khoản.
- Múi giờ mặc định Asia/Ho_Chi_Minh; ngôn ngữ giao diện duy nhất ở MVP là tiếng Việt.
- Thời gian lưu nhật ký kiểm toán: tối thiểu 2 năm (sẽ chốt cùng chính sách lưu trữ ở 014 và ý kiến pháp lý).
- Định danh "vị trí ước lượng" của phiên chỉ ở mức quốc gia/thành phố hoặc không hiển thị nếu cần thêm dịch vụ bên ngoài.
