import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api/errors";
import { splitApiError, toApiError } from "@/lib/forms";

describe("form error helpers", () => {
  it("puts known field errors next to fields and the rest at form level", () => {
    const e = new ApiError({
      status: 400,
      code: "validation_failed",
      fieldErrors: [
        { path: "newPassword", message: "Mật khẩu này quá phổ biến." },
        { path: "token", message: "Liên kết không hợp lệ." },
      ],
    });
    expect(splitApiError(e, ["newPassword"])).toEqual({
      fields: { newPassword: "Mật khẩu này quá phổ biến." },
      form: "Liên kết không hợp lệ.",
    });
  });
  it("uses the plain message when there are no field errors", () => {
    const e = new ApiError({ status: 429, code: "rate_limited" });
    expect(splitApiError(e, ["code"]).form).toContain("thử quá nhiều lần");
  });
  it("wraps unknown errors", () => {
    expect(toApiError(new Error("x")).code).toBe("unknown");
  });
});
