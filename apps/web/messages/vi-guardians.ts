/**
 * "Người giám hộ" tab, full version (T197, FR-010 → FR-013, FR-011a): add / search / link, verify, change history.
 * Plain Vietnamese, no technical codes.
 */
export const viGuardians = {
  add: "Thêm người giám hộ",
  addTitle: "Thêm người giám hộ cho trẻ",
  addBody: "Tìm người đã có trong hồ sơ của bạn hoặc nhập người mới.",
  searchLabel: "Tìm theo số điện thoại, email hoặc tên",
  searchHint: "Tên chỉ tìm trong các hồ sơ bạn được xem.",
  search: "Tìm",
  searching: "Đang tìm…",
  searchShort: "Nhập ít nhất 2 ký tự.",
  results: "Người đã có",
  noResult: "Không tìm thấy người phù hợp trong phạm vi của bạn. Hãy nhập người mới.",
  existsOutOfScope:
    "Người này đã có trong tổ chức. Bạn không xem được thông tin của họ — hãy nhờ quản lý cơ sở hoặc chủ trung tâm liên kết.",
  pickExisting: "Chọn {name}",
  newPerson: "Nhập người mới",
  picked: "Đã chọn: {name}",
  changePerson: "Chọn người khác",
  primaryContact: "Là người liên hệ chính",
  unverifiedNote:
    "Quan hệ mới ở trạng thái Chưa xác minh: chưa được ký đồng ý hay xem thông tin của trẻ cho đến khi xác minh.",
  save: "Thêm",
  added: "Đã thêm {name}. Quan hệ chưa xác minh.",
  needPerson: "Hãy chọn một người đã có hoặc nhập người mới.",
  // Verification (same step as "Ghi nhận đồng ý", without the consent part)
  verify: "Xác minh quan hệ",
  verifyTitle: "Xác minh quan hệ giám hộ",
  verifyBody: "Đối chiếu giấy tờ gốc trực tiếp. Chỉ ghi loại giấy tờ, không ghi số giấy tờ.",
  verifySubmit: "Xác nhận đã xác minh",
  verified: "Đã xác minh quan hệ của {name}.",
  // History
  history: "Lịch sử thay đổi",
  historyLoading: "Đang tải lịch sử…",
  historyEmpty: "Chưa có thay đổi nào được ghi lại.",
  historyLine: "{change} · {actor}",
  someone: "Hệ thống",
  change: {
    created: "Thêm quan hệ",
    updated: "Sửa thông tin quan hệ",
    verified: "Xác minh quan hệ",
    unverified: "Trở về Chưa xác minh",
    restricted: "Hạn chế quan hệ",
    ended: "Kết thúc quan hệ",
    account_link: "Thay đổi liên kết tài khoản",
  } as Record<string, string>,
} as const;
