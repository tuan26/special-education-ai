import { hash, verify } from "@node-rs/argon2";

/**
 * Password policy and hashing (T034, FR-012, R-04).
 * argon2id with at least OWASP minimum parameters (m=19 MiB, t=2, p=1); parameters are stored in the hash.
 */
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;
const ARGON2 = { memoryCost: 19_456, timeCost: 2, parallelism: 1, algorithm: 2 /* Argon2id */ } as const;

/**
 * Local list of very common passwords (no external breach API, R-04). Compared case-insensitively.
 * Limitation: a curated list; a larger public list can be bundled later without code changes.
 */
const COMMON = new Set([
  "1234567890",
  "12345678910",
  "123456789a",
  "0123456789",
  "1111111111",
  "0000000000",
  "1234512345",
  "qwertyuiop",
  "qwerty12345",
  "qwerty123456",
  "password12",
  "password123",
  "password1234",
  "passw0rd123",
  "iloveyou12",
  "abcd123456",
  "abc1234567",
  "a123456789",
  "1q2w3e4r5t",
  "1qaz2wsx3edc",
  "zxcvbnm123",
  "matkhau123",
  "matkhau1234",
  "matkhau12345",
  "anhyeuem123",
  "anhyeuem1234",
  "emyeuanh123",
  "hanoi12345",
  "saigon12345",
  "vietnam123",
  "vietnam1234",
  "baby123456",
  "chucmungnammoi",
  "khongbiet123",
  "123456aa",
  "admin12345",
  "admin123456",
  "welcome123",
  "letmein123",
  "trungtam123",
  "giaovien123",
  "phuhuynh123",
]);

export type PasswordProblem = "too_short" | "too_long" | "too_common" | "contains_identifier";

export function checkPasswordPolicy(
  password: string,
  identifiers: { email?: string | null; username?: string | null },
): PasswordProblem[] {
  const problems: PasswordProblem[] = [];
  const length = [...password].length;
  if (length < PASSWORD_MIN) problems.push("too_short");
  if (length > PASSWORD_MAX) problems.push("too_long");
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) problems.push("too_common");
  const ids = [identifiers.username, identifiers.email, identifiers.email?.split("@")[0]].filter(
    (v): v is string => !!v && v.length >= 4,
  );
  if (ids.some((id) => lower.includes(id.toLowerCase()))) problems.push("contains_identifier");
  return problems;
}

export const PASSWORD_MESSAGES: Record<PasswordProblem, string> = {
  too_short: `Mật khẩu cần ít nhất ${PASSWORD_MIN} ký tự.`,
  too_long: `Mật khẩu tối đa ${PASSWORD_MAX} ký tự.`,
  too_common: "Mật khẩu này quá phổ biến, vui lòng chọn mật khẩu khác.",
  contains_identifier: "Mật khẩu không được chứa email hoặc tên đăng nhập.",
};

export const hashPassword = (password: string) => hash(password, ARGON2);
export const verifyPassword = (passwordHash: string, password: string) => verify(passwordHash, password);

/** Fixed dummy hash used when the account does not exist, so response time does not reveal it (R-16). */
let dummyHash: Promise<string> | null = null;
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword("dummy-password-for-timing-equalization");
  return dummyHash;
}
