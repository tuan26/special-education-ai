import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CompletenessMeter } from "@/components/students/completeness-meter";
import { SourceBadge } from "@/components/students/source-badge";
import { SpecialistOverviewView } from "@/components/students/specialist-overview/specialist-overview";
import { StatusBadge, statusLabel } from "@/components/students/status-badge";
import { StudentChip } from "@/components/students/student-chip";
import { SyntheticLabel } from "@/components/students/synthetic-label";
import { TeacherCardView } from "@/components/students/teacher-card";
import { DOMAIN_CODES, type TeacherCard } from "@/lib/students/types";

// T038: shared 002 UI pieces. Text must carry meaning (FR-084), synthetic records always labelled (FR-069).
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const STUDENT = {
  fullName: "Trần Gia Bảo",
  preferredName: "Bin",
  birthMonth: "2020-03-01",
  isSynthetic: true,
};

describe("SyntheticLabel", () => {
  it("shows the words GIẢ LẬP plus an explanation for screen readers", () => {
    const t = text(html(h(SyntheticLabel)));
    expect(t).toContain("GIẢ LẬP");
    expect(t).toContain("Dữ liệu giả lập, không phải trẻ thật");
  });
});

describe("StatusBadge", () => {
  it("labels every state in Vietnamese (never only colour)", () => {
    expect(statusLabel({ kind: "enrollment", value: "intake" })).toBe("Đang tiếp nhận");
    expect(statusLabel({ kind: "enrollment", value: "active" })).toBe("Đang học");
    expect(statusLabel({ kind: "verification", value: "unverified" })).toBe("Chưa xác minh");
    expect(statusLabel({ kind: "verification", value: "verified" })).toBe("Đã xác minh");
    expect(statusLabel({ kind: "verification", value: "superseded" })).toBe("Đã thay thế");
    expect(statusLabel({ kind: "link", value: "pending" })).toBe("Chờ xác minh");
    expect(statusLabel({ kind: "link", value: "revoked" })).toBe("Đã thu hồi");
    expect(statusLabel({ kind: "relation", value: "restricted" })).toBe("Hạn chế");
    expect(text(html(h(StatusBadge, { kind: "enrollment", value: "paused" })))).toBe("Tạm nghỉ");
  });
});

describe("SourceBadge", () => {
  it("names the source with words and a hidden 'Nguồn:' prefix", () => {
    const t = text(html(h(SourceBadge, { code: "N4_PARENT_REPORTED" })));
    expect(t).toBe("Nguồn: Phụ huynh cung cấp");
    expect(text(html(h(SourceBadge, { code: "N3_TEACHER_OBSERVATION" })))).toContain("Giáo viên quan sát");
  });
  it("never prints the internal code", () => {
    expect(html(h(SourceBadge, { code: "N5_SPECIALIST_JUDGEMENT" }))).not.toMatch(/N5|SPECIALIST/);
  });
});

describe("StudentChip (FR-086)", () => {
  const today = new Date("2026-12-04T03:00:00Z");
  it("shows initials, full name, everyday name, age and the synthetic label", () => {
    const markup = html(h(StudentChip, { student: STUDENT, today }));
    const t = text(markup);
    expect(t).toContain("GB");
    expect(t).toContain("Trần Gia Bảo");
    expect(t).toContain("(Bin)");
    expect(t).toContain("6 tuổi");
    expect(t).toContain("GIẢ LẬP");
  });
  it("omits the synthetic label for real records and can be a link / heading", () => {
    const markup = html(
      h(StudentChip, {
        student: { ...STUDENT, isSynthetic: false },
        today,
        href: "/hoc-sinh/x",
        headingLevel: 1,
      }),
    );
    expect(markup).not.toContain("GIẢ LẬP");
    expect(markup).toContain('href="/hoc-sinh/x"');
    expect(markup).toMatch(/<h1[^>]*>Trần Gia Bảo/);
  });
  it("uses the photo when there is one (decorative alt, the name is next to it)", () => {
    const markup = html(h(StudentChip, { student: { ...STUDENT, photoUrl: "/p.jpg" }, today }));
    expect(markup).toContain('src="/p.jpg"');
    expect(markup).toContain('alt=""');
  });
});

describe("CompletenessMeter (FR-043a)", () => {
  it("says x/8 groups in words, or 'Hồ sơ đầy đủ'", () => {
    expect(text(html(h(CompletenessMeter, { value: { done: 6, total: 8 } })))).toBe("Hồ sơ đủ 6/8 nhóm");
    expect(text(html(h(CompletenessMeter, { value: { done: 8, total: 8 } })))).toBe("Hồ sơ đầy đủ");
  });
});

const item = (id: string, kind: TeacherCard["safetyNotes"][number]["kind"], content: string) => ({
  id,
  kind,
  content,
  sourceCode: "N3_TEACHER_OBSERVATION" as const,
  status: "active" as const,
});
const CARD: TeacherCard = {
  student: { id: "s1", ...STUDENT, branchName: "CN (GIẢ LẬP)" },
  safetyNotes: [item("a", "safety_note", "Dị ứng đậu phộng")],
  interests: [item("b", "interest", "Xe lửa")],
  strengths: [item("c", "strength", "Nhớ đường")],
  supportNeeds: [item("d", "support_need", "Báo trước khi chuyển hoạt động")],
  helpfulSupports: [item("e", "helpful_support", "Đếm ngược 5–1")],
  motivators: [item("f", "motivator", "Được chọn đồ chơi")],
  appliedApproaches: [item("g", "applied_approach", "Lịch hình ảnh")],
  assignees: [{ membershipId: "m", displayName: "Cô Mai Anh (GIẢ LẬP)", careRole: "lead_teacher" }],
  sharedRecommendations: [],
  safetyState: "has_data",
};

describe("TeacherCardView (FR-083)", () => {
  it("shows the 8 contents on one view, safety first (founder 2026-12-04)", () => {
    const t = text(html(h(TeacherCardView, { card: CARD })));
    const order = [
      "Lưu ý an toàn",
      "Trẻ thích",
      "Điểm mạnh",
      "Cần hỗ trợ",
      "Cách hỗ trợ đã hiệu quả",
      "Người phụ trách",
    ];
    let last = -1;
    for (const label of order) {
      const at = t.indexOf(label);
      expect(at, label).toBeGreaterThan(last);
      last = at;
    }
    expect(t).toContain("Dị ứng đậu phộng");
    expect(t).toContain("Giáo viên chính");
  });
  it("tells 'Không có lưu ý' apart from 'no information yet' (FR-043)", () => {
    const none = text(
      html(h(TeacherCardView, { card: { ...CARD, safetyNotes: [], safetyState: "none_confirmed" } })),
    );
    expect(none).toContain("Không có lưu ý an toàn");
    const noData = text(
      html(h(TeacherCardView, { card: { ...CARD, safetyNotes: [], safetyState: "no_data" } })),
    );
    expect(noData).toContain("Chưa có thông tin lưu ý an toàn");
  });
});

describe("TeacherCardView with real API fields (T066)", () => {
  it("phone summary lists the 3 most important items; '+N' when more than the top 3 exist", () => {
    const t = text(html(h(TeacherCardView, { card: { ...CARD, counts: { interests: 5 } } })));
    expect(t).toContain("Điều quan trọng nhất");
    expect(t).toContain("và 4 mục khác");
  });
  it("profile not visible (S0 only): no safety panel or profile lists, an explanation, people in charge kept", () => {
    const t = text(
      html(
        h(TeacherCardView, {
          card: { ...CARD, profileVisible: false, safetyNotes: [], interests: [], strengths: [] },
        }),
      ),
    );
    expect(t).toContain("Bạn chỉ xem được thông tin cơ bản");
    expect(t).not.toContain("Lưu ý an toàn");
    expect(t).not.toContain("Trẻ thích");
    expect(t).toContain("Người phụ trách");
    expect(t).toContain("Cô Mai Anh (GIẢ LẬP)");
  });
  it("development domains that have information are listed by name", () => {
    const t = text(
      html(
        h(TeacherCardView, {
          card: {
            ...CARD,
            developmentDomains: [{ domainCode: "COMMUNICATION", dataState: "has_data", doesWell: "Chỉ tay" }],
          },
        }),
      ),
    );
    expect(t).toContain("Hồ sơ phát triển");
    expect(t).toContain("Giao tiếp và ngôn ngữ");
    expect(t).toContain("Chỉ tay");
  });
});

describe("SpecialistOverviewView (FR-083b)", () => {
  it("lists the 9 domains with explicit data states", () => {
    const t = text(
      html(
        h(SpecialistOverviewView, {
          data: {
            student: CARD.student,
            domains: DOMAIN_CODES.map((domainCode) => ({ domainCode, dataState: "no_data" as const })),
            priorAssessments: [],
            externalAssessments: [],
            strengths: [],
            supportNeeds: [],
            familyPriorities: [],
            appliedApproaches: [],
            recentUpdates: [],
          },
          missing: [{ group: "consent_m1" }],
        }),
      ),
    );
    for (const d of ["Giao tiếp và ngôn ngữ", "Vận động", "Nhu cầu hỗ trợ cảm giác"]) expect(t).toContain(d);
    expect(t).toContain("0/9 lĩnh vực có thông tin");
    expect(t).toContain("Mong muốn của gia đình");
    expect(t).toContain("Hoạt động và phương pháp đã áp dụng");
    expect(t).toContain("Chuẩn bị lập kế hoạch IEP");
    expect(t).toContain("Đồng ý lưu hồ sơ giáo dục");
    expect(t).toContain("Lịch sử đánh giá");
    expect(t).toContain("Nguồn dữ liệu");
    expect(t).toContain("Cập nhật chuyên môn gần đây");
  });
});
