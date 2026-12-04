/**
 * SYNTHETIC DATA ONLY (GIẢ LẬP) — invented Vietnamese names, no real child, family, staff or centre.
 * Used exclusively by mock-adapter.ts in development/test builds (see data-source.ts `chooseDataSourceKind`).
 * Every student has `isSynthetic: true`, so the UI always shows the "GIẢ LẬP" label (FR-069).
 */
import type {
  AssignableMember,
  AssigneeRef,
  BranchOption,
  CompletenessGroup,
  DevelopmentDomain,
  EnrollmentStatus,
  ExternalAssessmentMeta,
  GuardianRelationship,
  PriorAssessment,
  ProfileItem,
  StudentAssignment,
  StudentFlag,
} from "./types";

const id = (n: number) => `00000000-0000-7002-8000-${String(n).padStart(12, "0")}`;

export const MOCK_BRANCHES: BranchOption[] = [
  { id: id(901), name: "Chi nhánh Hoa Sen (GIẢ LẬP)" },
  { id: id(902), name: "Chi nhánh Bình Minh (GIẢ LẬP)" },
];
const [B1, B2] = [MOCK_BRANCHES[0]!, MOCK_BRANCHES[1]!];

export const MOCK_STAFF = {
  maiAnh: { membershipId: id(801), displayName: "Cô Mai Anh (GIẢ LẬP)", role: "teacher" as const },
  quang: { membershipId: id(802), displayName: "Thầy Quang (GIẢ LẬP)", role: "teacher" as const },
  thuHa: { membershipId: id(803), displayName: "Cô Thu Hà (GIẢ LẬP)", role: "teacher" as const },
  ngocLan: {
    membershipId: id(811),
    displayName: "Chuyên gia Ngọc Lan (GIẢ LẬP)",
    role: "specialist" as const,
  },
  ducHuy: { membershipId: id(812), displayName: "Chuyên gia Đức Huy (GIẢ LẬP)", role: "specialist" as const },
};

/** The teacher / specialist the synthetic session "is" when the viewer has that role. */
export const MOCK_VIEWER = { teacher: MOCK_STAFF.maiAnh, specialist: MOCK_STAFF.ngocLan };

const lead = (s: { membershipId: string; displayName: string }, careRole: AssigneeRef["careRole"]) => ({
  membershipId: s.membershipId,
  displayName: s.displayName,
  careRole,
});

export interface MockStudent {
  id: string;
  studentCode: string;
  fullName: string;
  preferredName?: string;
  birthMonth: string;
  dateOfBirth: string;
  branch: BranchOption;
  status: EnrollmentStatus;
  startsOn: string;
  groupLabel?: string;
  assignees: AssigneeRef[];
  missing: CompletenessGroup[];
  flags: StudentFlag[];
}

const s = (
  n: number,
  fullName: string,
  preferredName: string | undefined,
  dob: string,
  branch: BranchOption,
  status: EnrollmentStatus,
  assignees: AssigneeRef[],
  missing: CompletenessGroup[],
  extraFlags: StudentFlag[] = [],
): MockStudent => {
  const flags: StudentFlag[] = [...extraFlags];
  if (!assignees.length) flags.push("no_assignee");
  if (missing.length) flags.push("incomplete");
  if (missing.includes("consent_m1")) flags.push("no_consent");
  if (missing.includes("guardian_with_authority")) flags.push("guardian_unverified");
  return {
    id: id(n),
    studentCode: `HS${String(n).padStart(5, "0")}`,
    fullName,
    ...(preferredName ? { preferredName } : {}),
    birthMonth: `${dob.slice(0, 7)}-01`,
    dateOfBirth: dob,
    branch,
    status,
    startsOn: "2026-09-07",
    groupLabel: branch === B1 ? "Lớp Mầm (GIẢ LẬP)" : "Lớp Chồi (GIẢ LẬP)",
    assignees,
    missing,
    flags,
  };
};

const { maiAnh, quang, thuHa, ngocLan, ducHuy } = MOCK_STAFF;

export const MOCK_STUDENTS: MockStudent[] = [
  s(
    1,
    "Trần Gia Bảo",
    "Bin",
    "2020-03-14",
    B1,
    "active",
    [lead(maiAnh, "lead_teacher"), lead(ngocLan, "lead_specialist")],
    [],
  ),
  s(
    2,
    "Lê Ngọc Hân",
    "Na",
    "2019-11-02",
    B1,
    "active",
    [lead(maiAnh, "lead_teacher"), lead(ngocLan, "lead_specialist")],
    ["development_domains"],
  ),
  s(
    3,
    "Phạm Minh Khôi",
    undefined,
    "2021-06-20",
    B1,
    "active",
    [lead(quang, "lead_teacher"), lead(ngocLan, "lead_specialist")],
    ["interest", "strength"],
  ),
  s(
    4,
    "Võ Thảo Vy",
    "Mít",
    "2020-08-09",
    B1,
    "intake",
    [],
    [
      "guardian_with_authority",
      "consent_m1",
      "assignees",
      "safety_notes",
      "strength",
      "interest",
      "support_need",
      "development_domains",
    ],
  ),
  s(
    5,
    "Đặng Quốc Anh",
    undefined,
    "2019-01-25",
    B1,
    "active",
    [lead(maiAnh, "lead_teacher")],
    ["assignees", "development_domains"],
  ),
  s(
    6,
    "Bùi Khánh Linh",
    "Bông",
    "2021-02-11",
    B1,
    "paused",
    [lead(thuHa, "lead_teacher"), lead(ducHuy, "lead_specialist")],
    [],
  ),
  s(
    7,
    "Hoàng Đức Thịnh",
    undefined,
    "2020-12-30",
    B1,
    "intake",
    [],
    ["consent_m1", "assignees", "safety_notes", "development_domains"],
  ),
  s(
    8,
    "Ngô Bảo Ngọc",
    "Su",
    "2019-07-17",
    B2,
    "active",
    [lead(thuHa, "lead_teacher"), lead(ducHuy, "lead_specialist")],
    ["safety_notes"],
  ),
  s(
    9,
    "Đỗ Hải Đăng",
    undefined,
    "2020-05-05",
    B2,
    "active",
    [lead(quang, "lead_teacher"), lead(ducHuy, "lead_specialist")],
    [],
  ),
  s(
    10,
    "Huỳnh Thanh Trúc",
    "Kem",
    "2021-09-01",
    B2,
    "intake",
    [lead(thuHa, "teacher")],
    ["guardian_with_authority", "consent_m1", "assignees", "interest"],
  ),
  s(11, "Phan Nhật Minh", undefined, "2019-04-22", B2, "withdrawn", [], ["assignees"]),
  s(
    12,
    "Lý Tường Vi",
    "Mây",
    "2020-10-10",
    B1,
    "active",
    [lead(maiAnh, "teacher"), lead(ngocLan, "consulting_specialist")],
    ["support_need"],
  ),
];

const item = (
  n: number,
  kind: ProfileItem["kind"],
  content: string,
  sourceCode: ProfileItem["sourceCode"],
  extra: Partial<ProfileItem> = {},
): ProfileItem => ({
  id: id(5000 + n),
  kind,
  content,
  sourceCode,
  status: "active",
  recordedOn: "2026-11-20",
  ...extra,
});

/** Profile items keyed by student number (only a few students have a rich profile). */
export const MOCK_PROFILE: Record<number, ProfileItem[]> = {
  1: [
    item(1, "safety_note", "Dị ứng đậu phộng — không cho ăn bánh, kẹo có đậu phộng.", "N4_PARENT_REPORTED", {
      essentialSafety: true,
    }),
    item(
      2,
      "safety_note",
      "Khi ồn quá: đưa bé ra góc yên tĩnh, cho cầm gối nhỏ, nói nhẹ và chậm.",
      "N5_SPECIALIST_JUDGEMENT",
      { essentialSafety: true },
    ),
    item(3, "interest", "Xe lửa đồ chơi", "N4_PARENT_REPORTED", {
      category: "object",
      details: { level: "very_much", usedAsReward: true },
    }),
    item(4, "interest", "Nghe nhạc thiếu nhi", "N3_TEACHER_OBSERVATION", { category: "sensory" }),
    item(5, "interest", "Xếp khối theo màu", "N3_TEACHER_OBSERVATION", { category: "activity" }),
    item(6, "strength", "Nhớ đường đi trong trung tâm rất tốt", "N3_TEACHER_OBSERVATION"),
    item(7, "strength", "Nhận biết và gọi tên 10 màu", "N2_EDUCATIONAL_ASSESSMENT", {
      domainCode: "LEARNING_SKILLS",
    }),
    item(8, "strength", "Thích giúp cô dọn đồ chơi", "N3_TEACHER_OBSERVATION"),
    item(
      9,
      "support_need",
      "Cần báo trước khi chuyển hoạt động (thẻ hình 'Tiếp theo')",
      "N5_SPECIALIST_JUDGEMENT",
      { category: "behavior" },
    ),
    item(10, "support_need", "Cần hỗ trợ khi cầm bút và cài cúc áo", "N3_TEACHER_OBSERVATION", {
      category: "motor",
    }),
    item(11, "helpful_support", "Đếm ngược 5–4–3–2–1 trước khi dừng chơi", "N3_TEACHER_OBSERVATION", {
      details: { context: "Chuyển hoạt động" },
    }),
    item(12, "helpful_support", "Lịch hình ảnh dán trên bàn", "N5_SPECIALIST_JUDGEMENT", {
      details: { context: "Đầu buổi học" },
    }),
    item(13, "helpful_support", "Khen cụ thể ngay khi bé làm được", "N4_PARENT_REPORTED", {
      details: { context: "Cả ngày" },
    }),
    item(
      14,
      "family_priority",
      "Gia đình mong bé tự đi vệ sinh và nói được câu 3 từ khi cần giúp.",
      "N4_PARENT_REPORTED",
      { details: { rank: 1 } },
    ),
    item(15, "family_priority", "Bé chơi được cùng anh họ mà không giành đồ.", "N4_PARENT_REPORTED", {
      details: { rank: 2 },
    }),
    item(16, "applied_approach", "Lịch trình trực quan bằng hình ảnh", "N5_SPECIALIST_JUDGEMENT", {
      details: { period: "09/2026 – nay", resultNote: "Bé chuyển hoạt động bình tĩnh hơn.", place: "center" },
    }),
    item(17, "applied_approach", "Đọc truyện tranh cùng bố mẹ mỗi tối", "N4_PARENT_REPORTED", {
      details: {
        period: "06/2026 – nay",
        resultNote: "Bé chủ động chỉ tranh và gọi tên con vật.",
        place: "home",
      },
    }),
    item(18, "applied_approach", "Tập vận động tinh ở trường mầm non cũ", "N4_PARENT_REPORTED", {
      details: {
        period: "2025 – 2026",
        resultNote: "Gia đình thấy bé cầm thìa vững hơn.",
        place: "elsewhere",
      },
    }),
  ],
  2: [
    item(
      31,
      "safety_note",
      "Hay chạy ra cửa khi nghe tiếng xe máy — luôn đóng cổng.",
      "N3_TEACHER_OBSERVATION",
      { essentialSafety: true },
    ),
    item(32, "interest", "Vẽ bằng màu sáp", "N3_TEACHER_OBSERVATION"),
    item(33, "interest", "Chơi cát", "N4_PARENT_REPORTED"),
    item(34, "strength", "Bắt chước động tác rất nhanh", "N3_TEACHER_OBSERVATION"),
    item(35, "support_need", "Cần hình ảnh minh họa khi nghe hướng dẫn dài", "N5_SPECIALIST_JUDGEMENT", {
      category: "communication",
    }),
    item(36, "helpful_support", "Chỉ vào hình trước, nói sau", "N3_TEACHER_OBSERVATION"),
  ],
};

export const MOCK_DOMAINS: Record<number, DevelopmentDomain[]> = {
  1: [
    {
      domainCode: "COMMUNICATION",
      dataState: "has_data",
      currentDescription: "Nói câu 2 từ, dùng thẻ hình khi cần giúp.",
      doesWell: "Gọi tên đồ vật quen thuộc.",
      difficulties: "Chưa hỏi lại khi không hiểu.",
      sourceCode: "N5_SPECIALIST_JUDGEMENT",
      recordedOn: "2026-11-15",
    },
    {
      domainCode: "SOCIAL_INTERACTION",
      dataState: "has_data",
      currentDescription: "Chơi cạnh bạn, ít chủ động mời bạn chơi.",
      sourceCode: "N3_TEACHER_OBSERVATION",
      recordedOn: "2026-11-18",
    },
    {
      domainCode: "PLAY_ENGAGEMENT",
      dataState: "has_data",
      currentDescription: "Tập trung 10 phút với trò xếp khối.",
      sourceCode: "N3_TEACHER_OBSERVATION",
      recordedOn: "2026-11-18",
    },
    {
      domainCode: "SELF_CARE",
      dataState: "has_data",
      currentDescription: "Tự ăn bằng thìa; cần giúp khi mặc áo.",
      sourceCode: "N4_PARENT_REPORTED",
      recordedOn: "2026-10-30",
    },
    { domainCode: "MOTOR", dataState: "not_assessed" },
    {
      domainCode: "LEARNING_SKILLS",
      dataState: "has_data",
      currentDescription: "Nhận biết màu, đếm tới 5.",
      sourceCode: "N2_EDUCATIONAL_ASSESSMENT",
      recordedOn: "2026-09-20",
    },
    {
      domainCode: "EMOTION_REGULATION",
      dataState: "has_data",
      currentDescription: "Dễ quá tải khi ồn; bình tĩnh lại sau 3–5 phút ở góc yên tĩnh.",
      sourceCode: "N5_SPECIALIST_JUDGEMENT",
      recordedOn: "2026-11-15",
    },
    { domainCode: "ADAPTIVE", dataState: "unknown" },
    { domainCode: "SENSORY", dataState: "no_data" },
  ],
};

export const MOCK_PRIOR_ASSESSMENTS: Record<number, PriorAssessment[]> = {
  1: [
    {
      id: id(6001),
      assessorName: "Trường Mầm non Ánh Dương (GIẢ LẬP)",
      assessedOn: "2026-05-12",
      toolName: "Phiếu quan sát cuối năm",
      summary: "Bé hợp tác tốt với cô quen; cần hỗ trợ khi chuyển hoạt động và khi cầm bút.",
      isVerbatim: false,
      sourceCode: "N2_EDUCATIONAL_ASSESSMENT",
    },
  ],
};

export const MOCK_EXTERNAL: Record<number, ExternalAssessmentMeta[]> = {
  1: [
    {
      id: id(7001),
      recordType: "Khám phát triển",
      facilityName: "Phòng khám Nhi Mặt Trời (GIẢ LẬP)",
      examinedOn: "2026-04-03",
      verificationStatus: "verified",
    },
    {
      id: id(7002),
      recordType: "Đánh giá ngôn ngữ",
      facilityName: "Trung tâm Ngôn ngữ Sao Mai (GIẢ LẬP)",
      examinedOn: "2026-10-21",
      verificationStatus: "unverified",
    },
  ],
};

export const MOCK_GUARDIANS: Record<number, GuardianRelationship[]> = {
  1: [
    {
      id: id(3001),
      guardian: {
        id: id(3101),
        fullName: "Trần Thị Hồng (GIẢ LẬP)",
        phone: "+84900000101",
        email: "me.bin@vi-du.invalid",
      },
      relationType: "mother",
      hasConsentAuthority: true,
      mayBeContacted: true,
      isPrimaryContact: true,
      status: "active",
      verificationStatus: "verified",
      verifiedAt: "2026-09-08T02:00:00Z",
      verifiedByName: "Quản lý Hoa Sen (GIẢ LẬP)",
      accountLinks: [{ id: id(3201), status: "verified", accountName: "me.bin" }],
    },
    {
      id: id(3002),
      guardian: { id: id(3102), fullName: "Trần Văn Nam (GIẢ LẬP)", phone: "+84900000102" },
      relationType: "father",
      hasConsentAuthority: true,
      mayBeContacted: true,
      isPrimaryContact: false,
      status: "active",
      verificationStatus: "unverified",
      accountLinks: [{ id: id(3202), status: "pending", accountName: "bo.bin" }],
    },
    {
      id: id(3003),
      guardian: { id: id(3103), fullName: "Nguyễn Văn Tư (GIẢ LẬP)", phone: "+84900000103" },
      relationType: "grandparent",
      hasConsentAuthority: false,
      mayBeContacted: true,
      isPrimaryContact: false,
      status: "restricted",
      verificationStatus: "unverified",
      accountLinks: [],
    },
  ],
};

export const MOCK_ASSIGNMENT_HISTORY: Record<number, StudentAssignment[]> = {
  1: [
    {
      id: id(4001),
      membershipId: maiAnh.membershipId,
      displayName: maiAnh.displayName,
      careRole: "lead_teacher",
      startsOn: "2026-09-07",
    },
    {
      id: id(4002),
      membershipId: ngocLan.membershipId,
      displayName: ngocLan.displayName,
      careRole: "lead_specialist",
      startsOn: "2026-09-07",
    },
    {
      id: id(4003),
      membershipId: thuHa.membershipId,
      displayName: thuHa.displayName,
      careRole: "teacher",
      startsOn: "2026-09-07",
      endsOn: "2026-10-31",
    },
  ],
};

export const MOCK_ASSIGNABLE: AssignableMember[] = [
  { ...maiAnh, activeStudentCount: 4 },
  { ...quang, activeStudentCount: 2 },
  { ...thuHa, activeStudentCount: 3 },
  { ...ngocLan, activeStudentCount: 4 },
  { ...ducHuy, activeStudentCount: 3 },
];

export const mockStudentNumber = (studentId: string) => Number(studentId.slice(-12));
