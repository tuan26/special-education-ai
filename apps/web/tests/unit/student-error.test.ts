import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StudentErrorState, gateCodeOf } from "@/components/students/student-error";
import { messageForCode } from "@/lib/api/errors";
import { vi } from "@/messages/vi";

// Lane H (d): 409 consent_required shows the consent message under its own title, never "Đã có lỗi xảy ra".
describe("StudentErrorState", () => {
  it("recognises the consent gate from the code or from the message built by the client", () => {
    expect(gateCodeOf("x", "consent_required")).toBe("consent_required");
    expect(gateCodeOf(messageForCode("consent_required"))).toBe("consent_required");
    expect(gateCodeOf(messageForCode("real_data_locked"))).toBe("real_data_locked");
    expect(gateCodeOf(messageForCode("internal_error"))).toBeNull();
  });
  it("renders the consent title and message, no generic error title, no retry", () => {
    const html = renderToStaticMarkup(
      h(StudentErrorState, { message: messageForCode("consent_required"), onRetry: () => undefined }),
    );
    expect(html).toContain(vi.students.gate.consentTitle);
    expect(html).toContain(vi.apiErrors.consent_required);
    expect(html).not.toContain(vi.states.errorTitle);
    expect(html).not.toContain(vi.common.retry);
  });
  it("other errors keep the generic error state", () => {
    const html = renderToStaticMarkup(h(StudentErrorState, { message: messageForCode("internal_error") }));
    expect(html).toContain(vi.states.errorTitle);
  });
});
