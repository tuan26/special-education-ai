import { z } from "zod";

/**
 * Environment configuration (T025). Validated at startup; secrets are never logged.
 */
const Env = z
  .object({
    APP_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
    APP_ORIGIN: z.url().default("http://localhost:3000"),
    HTTP_PORT: z.coerce.number().int().default(3001),
    /** Loopback by default for local runs; the container image sets 0.0.0.0 so the web container can reach it. */
    HTTP_HOST: z.string().default("127.0.0.1"),
    /** proxy-addr trust setting for X-Forwarded-For (e.g. "loopback" behind the Next.js proxy). */
    TRUST_PROXY: z.string().optional(),
    DATABASE_HOST: z.string().default("127.0.0.1"),
    DATABASE_PORT: z.coerce.number().int().default(5432),
    DATABASE_NAME: z.string().default("sea"),
    DB_APP_USER_PASSWORD: z.string().min(12),
    DB_APP_JOB_PASSWORD: z.string().min(12),
    DB_APP_PLATFORM_PASSWORD: z.string().min(12),
    DB_MIGRATOR_PASSWORD: z.string().min(12).optional(),
    MFA_ENC_KEY_V1: z.string().min(32),
    /** Rotation (FR-035b): add the next version, switch CURRENT, re-encrypt, then remove the old key. */
    MFA_ENC_KEY_V2: z.string().min(32).optional(),
    MFA_ENC_KEY_CURRENT: z.coerce.number().int().min(1).max(2).default(1),
    JOB_SIGNING_KEY_V1: z.string().min(32),
    JOB_SIGNING_KEY_V2: z.string().min(32).optional(),
    JOB_SIGNING_KEY_CURRENT: z.enum(["v1", "v2"]).default("v1"),
    FILE_SIGNING_KEY_V1: z.string().min(32),
    FILE_STORAGE_DIR: z.string().default("./var/files"),
    /** Operator mailbox for error alerts (FR-035). */
    OPS_ALERT_EMAIL: z.email().optional(),
    SMTP_HOST: z.string().default("127.0.0.1"),
    SMTP_PORT: z.coerce.number().int().default(1025),
    SMTP_FROM: z.string().default("Giáo dục Đặc biệt <no-reply@example.invalid>"),
    /**
     * Malware scanning of uploaded files (002 R2-09, FR-051, FR-051a). `clamd` talks INSTREAM to a ClamAV daemon on the
     * internal network; `fake` (EICAR detection only) is for local tests and is rejected in production.
     */
    MALWARE_SCANNER: z.enum(["clamd", "fake"]).default("clamd"),
    CLAMD_HOST: z.string().min(1).default("clamav"),
    CLAMD_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
    /** Files scanned at the same time (queue concurrency, FQ-5); raise only after the T176 benchmark. */
    CLAMD_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(1),
    /** Per-file scan timeout; a timeout ends as `failed`, never `clean`. */
    CLAMD_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600_000).default(60_000),
  })
  .superRefine((env, ctx) => {
    if (env.APP_ENV === "production" && env.MALWARE_SCANNER !== "clamd") {
      ctx.addIssue({ code: "custom", path: ["MALWARE_SCANNER"], message: "production requires clamd" });
    }
  });
export type AppConfig = z.infer<typeof Env>;

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = Env.safeParse(source);
  if (!parsed.success) {
    // Only field names are reported, never values.
    const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid configuration: ${fields}`);
  }
  return parsed.data;
}

/** Database roles (data-model.md §3). The application never connects as app_owner or a superuser. */
export type DbRole = "app_user" | "app_job" | "app_platform" | "app_migrator";

export function connectionFor(config: AppConfig, role: Exclude<DbRole, "app_migrator">) {
  const password = {
    app_user: config.DB_APP_USER_PASSWORD,
    app_job: config.DB_APP_JOB_PASSWORD,
    app_platform: config.DB_APP_PLATFORM_PASSWORD,
  }[role];
  return {
    host: config.DATABASE_HOST,
    port: config.DATABASE_PORT,
    database: config.DATABASE_NAME,
    user: role,
    password,
  };
}
