/**
 * Every user-facing string of the web app (FR-036, R-19). Vietnamese, short sentences, no jargon (U8).
 * Code must never hard-code UI text; import from here.
 */
export const vi = {
  app: {
    name: "Giáo dục Đặc biệt",
    shortName: "GDĐB",
    description: "Phần mềm hỗ trợ trung tâm giáo dục đặc biệt",
    skipToContent: "Bỏ qua, tới nội dung chính",
  },

  common: {
    loading: "Đang tải…",
    saving: "Đang lưu…",
    retry: "Thử lại",
    cancel: "Hủy",
    close: "Đóng",
    back: "Quay lại",
    continue: "Tiếp tục",
    save: "Lưu",
    confirm: "Xác nhận",
    required: "bắt buộc",
    optional: "không bắt buộc",
    showPassword: "Hiện mật khẩu",
    hidePassword: "Ẩn mật khẩu",
    more: "Thêm",
    moreMenuTitle: "Tất cả mục",
    comingSoon: "Sắp có",
    syntheticData: "Dữ liệu giả lập",
  },

  status: {
    aiDraft: "Nháp AI",
    draft: "Nháp",
    confirmed: "Đã xác nhận",
    pendingReview: "Chờ duyệt",
    approved: "Đã duyệt",
    published: "Đã công bố",
  },

  roles: {
    owner: "Chủ trung tâm",
    branch_manager: "Quản lý chi nhánh",
    admin_staff: "Nhân viên hành chính",
    specialist: "Chuyên gia",
    teacher: "Giáo viên",
    parent: "Phụ huynh",
    platform_admin: "Quản trị viên hệ thống",
  },

  nav: {
    mainLabel: "Điều hướng chính",
    teacher: {
      today: "Hôm nay",
      students: "Học sinh",
      sessionLog: "Ghi nhận buổi học",
      sessionLogShort: "Ghi nhận",
      reports: "Báo cáo",
      profile: "Cá nhân",
    },
    specialist: {
      reviewQueue: "Công việc chờ duyệt",
      reviewQueueShort: "Chờ duyệt",
      students: "Học sinh",
      assessments: "Đánh giá",
      iep: "Chương trình IEP",
      iepShort: "IEP",
      progress: "Tiến bộ",
      library: "Thư viện",
    },
    manager: {
      overview: "Tổng quan",
      branches: "Chi nhánh",
      students: "Học sinh",
      staff: "Nhân sự",
      schedule: "Lịch học",
      quality: "Chất lượng",
      finance: "Tài chính",
      settings: "Cài đặt",
    },
    parent: {
      myChild: "Con của tôi",
      progress: "Tiến bộ",
      reports: "Báo cáo",
      homeActivities: "Hoạt động tại nhà",
      homeActivitiesShort: "Ở nhà",
      messages: "Trao đổi",
    },
    platform: {
      organizations: "Tổ chức",
      areaTitle: "Khu vực quản trị hệ thống",
      contextNotice: "Bạn đang ở ngữ cảnh nền tảng. Ở đây không xem được dữ liệu của trẻ.",
    },
    profile: "Cá nhân",
  },

  shell: {
    roleSwitcherLabel: "Vai trò đang làm việc",
    roleSwitcherHint: "Chọn vai trò để đổi menu và trang chủ.",
    switchRole: "Đổi vai trò",
    switchingRole: "Đang đổi vai trò…",
    roleSwitched: "Đã đổi sang vai trò {role}.",
    roleSwitchFailed: "Chưa đổi được vai trò. Vui lòng thử lại.",
    logout: "Đăng xuất",
    loggingOut: "Đang đăng xuất…",
    logoutConfirmTitle: "Đăng xuất khỏi thiết bị này?",
    logoutConfirmBody:
      "Bạn sẽ cần nhập lại mật khẩu ở lần dùng sau. Dữ liệu đã lưu trên hệ thống không bị ảnh hưởng.",
    userMenu: "Tài khoản",
    sessionLoadError: "Chưa tải được thông tin tài khoản.",
    sessionExpired: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  },

  offline: {
    banner: "Bạn đang ngoại tuyến. Một số chức năng tạm thời không dùng được.",
    backOnline: "Đã có mạng trở lại.",
    pageTitle: "Không có kết nối mạng",
    pageBody: "Thiết bị đang không kết nối Internet. Hãy kiểm tra Wi‑Fi hoặc dữ liệu di động rồi thử lại.",
    pageRetry: "Tải lại trang",
  },

  states: {
    errorTitle: "Đã có lỗi xảy ra",
    errorBody: "Hệ thống chưa xử lý được yêu cầu. Bạn hãy thử lại sau ít phút.",
    emptyTitle: "Chưa có dữ liệu",
    notFoundTitle: "Không tìm thấy trang",
    notFoundBody: "Trang bạn tìm không tồn tại hoặc bạn không có quyền xem.",
    goHome: "Về trang chủ",
    comingSoonTitle: "Tính năng này sắp có",
    comingSoonBody: "Chúng tôi đang hoàn thiện mục “{item}”. Mục này sẽ xuất hiện trong bản cập nhật sau.",
  },

  home: {
    greeting: "Xin chào, {name}",
    teacher: {
      title: "Hôm nay",
      emptyTitle: "Hôm nay chưa có buổi học nào",
      emptyBody: "Khi chuyên gia duyệt chương trình và quản lý xếp lịch, các buổi học của bạn sẽ hiện ở đây.",
      emptyAction: "Xem học sinh của tôi",
    },
    specialist: {
      title: "Công việc chờ duyệt",
      emptyTitle: "Không có việc chờ duyệt",
      emptyBody: "Chương trình IEP, báo cáo tuần và đề xuất cần bạn duyệt sẽ hiện ở đây, sắp xếp theo hạn.",
    },
    manager: {
      title: "Tổng quan",
      emptyTitle: "Chưa có việc cần xử lý",
      emptyBody: "Tài khoản chờ kích hoạt, nhật ký chưa hoàn thành và báo cáo quá hạn sẽ hiện ở đây.",
      emptyAction: "Mời nhân sự",
    },
    parent: {
      title: "Con của tôi",
      emptyTitle: "Chưa có thông tin mới",
      emptyBody: "Khi trung tâm công bố báo cáo hoặc hoạt động tại nhà, bạn sẽ thấy ở đây.",
    },
    platform: {
      title: "Tổ chức",
      emptyTitle: "Chưa có tổ chức nào",
      emptyBody: "Tạo tổ chức đầu tiên và mời chủ trung tâm.",
      emptyAction: "Tạo tổ chức",
    },
  },

  noOrg: {
    title: "Tài khoản chưa thuộc trung tâm nào",
    body: "Khi quản lý trung tâm thêm bạn vào trung tâm, menu và trang chủ theo vai trò sẽ hiện ở đây.",
  },
  mfaPending: {
    title: "Cần bật xác thực hai lớp",
  },

  profile: {
    title: "Cá nhân",
    description: "Thông tin tài khoản, vai trò và bảo mật.",
    rolesSection: "Vai trò của bạn",
    securitySection: "Bảo mật",
    sessions: "Phiên đăng nhập",
    sessionsHint: "Xem và đăng xuất các thiết bị khác.",
    password: "Đổi mật khẩu",
    passwordHint: "Mật khẩu từ 10 ký tự trở lên.",
    mfa: "Xác thực hai lớp",
    mfaHint: "Thêm một lớp bảo vệ khi đăng nhập.",
    recoveryEmail: "Email khôi phục",
    recoveryEmailHint: "Thêm email để tự lấy lại mật khẩu khi quên.",
    help: "Hướng dẫn sử dụng",
  },

  auth: {
    layoutTagline: "Đồng hành cùng giáo viên, chuyên gia và gia đình",
    login: {
      title: "Đăng nhập",
      description: "Dùng email hoặc tên đăng nhập do trung tâm cấp.",
      identifier: "Email hoặc tên đăng nhập",
      identifierHint: "Ví dụ: lan.nguyen hoặc lan@trungtam.vn",
      password: "Mật khẩu",
      rememberDevice: "Đây là thiết bị cá nhân của tôi",
      rememberDeviceHint:
        "Giữ đăng nhập tối đa 7 ngày trên thiết bị này. Không chọn nếu dùng máy chung. Một số vai trò quản trị không áp dụng.",
      submit: "Đăng nhập",
      submitting: "Đang đăng nhập…",
      forgot: "Quên mật khẩu?",
      haveCode: "Tôi có mã kích hoạt",
      invalidCredentials: "Tên đăng nhập hoặc mật khẩu chưa đúng. Vui lòng kiểm tra lại.",
      sessionExpired: "Phiên đăng nhập đã kết thúc. Vui lòng đăng nhập lại.",
      loggedOut: "Bạn đã đăng xuất.",
    },
    forgot: {
      title: "Quên mật khẩu",
      description: "Nhập email đã đăng ký. Chúng tôi sẽ gửi liên kết đặt lại mật khẩu (dùng trong 30 phút).",
      email: "Email",
      submit: "Gửi liên kết",
      submitting: "Đang gửi…",
      sentTitle: "Đã gửi yêu cầu",
      sentBody:
        "Nếu email này đã đăng ký, bạn sẽ nhận được liên kết đặt lại mật khẩu trong vài phút. Hãy kiểm tra cả hộp thư rác.",
      noEmailTitle: "Không có email?",
      noEmailBody:
        "Nếu bạn đăng nhập bằng tên đăng nhập, hãy dùng mã khôi phục đã lưu, hoặc gặp quản lý chi nhánh để được cấp mã đặt lại.",
      backToLogin: "Quay lại đăng nhập",
    },
    activate: {
      title: "Kích hoạt tài khoản",
      descriptionCode:
        "Nhập tên đăng nhập và mã kích hoạt trên phiếu trung tâm trao cho bạn, sau đó tự đặt mật khẩu.",
      descriptionLink: "Đặt mật khẩu để bắt đầu sử dụng tài khoản.",
      username: "Tên đăng nhập",
      activationCode: "Mã kích hoạt",
      activationCodeHint: "Gồm 10 ký tự, có hạn 72 giờ kể từ khi tạo.",
      newPassword: "Mật khẩu mới",
      newPasswordHint: "Từ 10 đến 128 ký tự. Nên dùng một câu dễ nhớ với bạn.",
      confirmPassword: "Nhập lại mật khẩu",
      privacyTitle: "Thông báo xử lý dữ liệu cá nhân",
      privacySample:
        "Nội dung mẫu — chờ nội dung chính thức đã duyệt (NB-03). Tài khoản dùng họ tên, tên đăng nhập hoặc email và nhật ký đăng nhập để bạn làm việc an toàn trên hệ thống. Bạn có quyền xem, yêu cầu sửa và yêu cầu xóa dữ liệu theo quy định.",
      privacyAccept: "Tôi đã đọc thông báo xử lý dữ liệu cá nhân",
      submit: "Kích hoạt",
      submitting: "Đang kích hoạt…",
    },
    mfa: {
      title: "Nhập mã xác thực",
      description: "Mở ứng dụng xác thực trên điện thoại và nhập mã 6 số đang hiển thị.",
      code: "Mã 6 số",
      codeHint: "Mã đổi sau mỗi 30 giây.",
      recoveryCode: "Mã khôi phục",
      recoveryCodeHint: "Mỗi mã khôi phục chỉ dùng được một lần.",
      useRecovery: "Dùng mã khôi phục",
      useCode: "Dùng mã từ ứng dụng",
      submit: "Xác nhận",
      submitting: "Đang kiểm tra…",
      setupRequired:
        "Vai trò của bạn bắt buộc bật xác thực hai lớp. Hãy liên hệ quản lý để được hướng dẫn thiết lập trước khi dùng quyền quản trị.",
      invalidCode: "Mã chưa đúng hoặc đã hết hạn. Vui lòng nhập mã mới.",
    },
  },

  validation: {
    required: "Vui lòng nhập {field}.",
    email: "Email chưa đúng định dạng. Ví dụ: ten@trungtam.vn",
    passwordLength: "Mật khẩu cần từ 10 đến 128 ký tự.",
    passwordMismatch: "Hai mật khẩu chưa khớp nhau.",
    otpFormat: "Mã gồm đúng 6 chữ số.",
    activationCodeFormat: "Mã kích hoạt gồm 10 ký tự.",
    privacyRequired: "Vui lòng đọc và đánh dấu đã đọc thông báo xử lý dữ liệu.",
  },

  /** ProblemDetail.code → plain-Vietnamese message (contracts ErrorCode + client-only codes). */
  apiErrors: {
    validation_failed: "Một số thông tin chưa hợp lệ. Vui lòng kiểm tra các ô được đánh dấu.",
    unauthenticated: "Bạn cần đăng nhập để tiếp tục.",
    access_token_expired: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
    not_found: "Không tìm thấy nội dung này, hoặc bạn không có quyền xem.",
    mfa_required: "Bạn cần bật xác thực hai lớp trước khi dùng chức năng này.",
    reauth_required: "Vì an toàn, vui lòng nhập lại mật khẩu để tiếp tục.",
    module_disabled: "Chức năng này chưa được bật cho trung tâm của bạn.",
    tenant_context_required: "Vui lòng chọn trung tâm và vai trò để tiếp tục.",
    tenant_context_mismatch: "Yêu cầu không khớp với trung tâm đang chọn. Vui lòng tải lại trang.",
    conflict: "Dữ liệu vừa được người khác thay đổi. Vui lòng tải lại để xem bản mới nhất.",
    last_owner: "Không thể thực hiện vì đây là chủ trung tâm cuối cùng.",
    rate_limited: "Bạn đã thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.",
    csrf_failed: "Phiên làm việc không hợp lệ. Vui lòng tải lại trang rồi thử lại.",
    recovery_not_eligible:
      "Tài khoản này không dùng được cách khôi phục này. Vui lòng liên hệ chủ trung tâm.",
    internal_error: "Hệ thống đang gặp sự cố. Vui lòng thử lại sau ít phút.",
    network_error: "Không kết nối được tới hệ thống. Vui lòng kiểm tra mạng rồi thử lại.",
    invalid_response: "Hệ thống trả về dữ liệu không như mong đợi. Vui lòng thử lại.",
    unknown: "Đã có lỗi xảy ra. Vui lòng thử lại.",
  },
} as const;

export type Messages = typeof vi;

/** Replace `{name}` placeholders. */
export function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}
