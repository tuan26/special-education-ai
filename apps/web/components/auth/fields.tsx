"use client";

import { TextField, type TextFieldProps } from "@/components/ui/field";
import { normalizeOtp, PASSWORD_MAX, PASSWORD_MIN } from "@/lib/format";
import { format, vi } from "@/messages/vi";

/** Client-side length check (the API also rejects common passwords and ones containing the username/email). */
export function passwordLengthError(value: string): string | undefined {
  if (!value) return format(vi.validation.required, { field: vi.auth.activate.newPassword.toLowerCase() });
  if (value.length < PASSWORD_MIN || value.length > PASSWORD_MAX) return vi.validation.passwordLength;
  return undefined;
}

/** New password with the rules as hint and a live length indicator. */
export function NewPasswordField({
  label = vi.auth.activate.newPassword,
  value,
  onChange,
  error,
  name = "newPassword",
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
  name?: string;
}) {
  const missing = PASSWORD_MIN - value.length;
  const status =
    value.length === 0
      ? ""
      : value.length > PASSWORD_MAX
        ? vi.auth.password.lengthTooLong
        : missing > 0
          ? format(vi.auth.password.lengthMissing, { n: missing })
          : vi.auth.password.lengthOk;
  return (
    <div className="flex flex-col gap-1.5">
      <TextField
        label={label}
        hint={vi.auth.password.rules}
        name={name}
        autoComplete="new-password"
        revealable
        value={value}
        onChange={(e) => onChange(e.target.value)}
        error={error}
        required
      />
      <p aria-live="polite" className="min-h-5 text-sm text-ink-muted">
        {status}
      </p>
    </div>
  );
}

/** 6-digit authenticator code: numeric keypad, one-time-code autofill, accepts "123 456". */
export function OtpField({
  value,
  onChange,
  label = vi.auth.mfa.code,
  hint = vi.auth.mfa.codeHint,
  ...rest
}: { value: string; onChange: (value: string) => void } & Omit<
  TextFieldProps,
  "value" | "onChange" | "label"
> & { label?: string }) {
  return (
    <TextField
      label={label}
      hint={hint}
      name="code"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]*"
      maxLength={7}
      value={value}
      onChange={(e) => onChange(normalizeOtp(e.target.value))}
      className="max-w-xs"
      {...rest}
    />
  );
}
