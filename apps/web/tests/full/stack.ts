import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * Full-stack E2E environment (T039, founder requirement III.3): real PostgreSQL 16 and Mailpit in Docker,
 * real API (app_user/app_platform roles) and real worker (app_job, SMTP → Mailpit), real Next.js build.
 * Synthetic data only. Distinct from the stubbed E2E (tests/e2e/stub-*.spec.ts, page.route).
 */
export const ROOT = resolve(HERE, "../../../..");
export const STATE_FILE = join(HERE, ".state.json");
export const WEB_PORT = 3300;
export const API_PORT = 3001;
const PG_PORT = 55433;
const MAIL_SMTP = 51025;
const MAIL_HTTP = 58025;
const PREFIX = "sea-e2e";

export interface StackState {
  env: Record<string, string>;
  mailpit: string;
  pids: number[];
}

export function stackEnv(): Record<string, string> {
  return {
    APP_ENV: "test",
    APP_ORIGIN: `http://127.0.0.1:${WEB_PORT}`,
    HTTP_PORT: String(API_PORT),
    TRUST_PROXY: "loopback",
    DATABASE_HOST: "127.0.0.1",
    DATABASE_PORT: String(PG_PORT),
    DATABASE_NAME: "sea",
    POSTGRES_SUPERUSER: "postgres",
    POSTGRES_SUPERUSER_PASSWORD: "e2e-admin-password-123",
    DB_MIGRATOR_PASSWORD: "e2e-migrator-password",
    DB_APP_USER_PASSWORD: "e2e-app-user-password",
    DB_APP_JOB_PASSWORD: "e2e-app-job-password",
    DB_APP_PLATFORM_PASSWORD: "e2e-app-platform-password",
    MFA_ENC_KEY_V1: "e2e-mfa-key-0123456789abcdef0123456789",
    JOB_SIGNING_KEY_V1: "e2e-job-key-0123456789abcdef0123456789",
    FILE_SIGNING_KEY_V1: "e2e-file-key-0123456789abcdef0123456789",
    FILE_STORAGE_DIR: mkdtempSync(join(tmpdir(), "sea-e2e-files-")),
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String(MAIL_SMTP),
    SMTP_FROM: "Giáo dục Đặc biệt <no-reply@example.invalid>",
    OPS_ALERT_EMAIL: "vanhanh@example.test",
    LOG_LEVEL: "warn",
  };
}

const docker = (...args: string[]) => execFileSync("docker", args, { stdio: "pipe" }).toString().trim();

async function waitFor(check: () => Promise<boolean>, what: string, timeoutMs = 60_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await check().catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`timeout waiting for ${what}`);
}

export async function startStack(): Promise<StackState> {
  stopContainers();
  const env = stackEnv();
  docker(
    "run",
    "-d",
    "--name",
    `${PREFIX}-pg`,
    "-e",
    `POSTGRES_PASSWORD=${env.POSTGRES_SUPERUSER_PASSWORD}`,
    "-e",
    "POSTGRES_DB=sea",
    "-p",
    `127.0.0.1:${PG_PORT}:5432`,
    "postgres:16-alpine",
  );
  docker(
    "run",
    "-d",
    "--name",
    `${PREFIX}-mail`,
    "-p",
    `127.0.0.1:${MAIL_SMTP}:1025`,
    "-p",
    `127.0.0.1:${MAIL_HTTP}:8025`,
    "axllent/mailpit:v1.27.11",
  );
  await waitFor(
    async () => docker("exec", `${PREFIX}-pg`, "pg_isready", "-U", "postgres").includes("accepting"),
    "postgres",
  );
  await new Promise((r) => setTimeout(r, 1500));
  const run = (script: string) =>
    execFileSync("pnpm", ["--filter", "@sea/api", script], {
      cwd: ROOT,
      env: { ...process.env, ...env },
      stdio: "pipe",
    });
  run("db:bootstrap");
  run("db:migrate");
  const spawnApi = (entry: string, log: string) => {
    const p: ChildProcess = spawn("pnpm", ["--filter", "@sea/api", "exec", "tsx", entry], {
      cwd: ROOT,
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    });
    const lines: string[] = [];
    p.stdout?.on("data", (d) => lines.push(String(d)));
    p.stderr?.on("data", (d) => lines.push(String(d)));
    p.on("exit", () => writeFileSync(join(HERE, log), lines.join("")));
    return p;
  };
  const api = spawnApi("src/main.http.ts", ".api.log");
  const worker = spawnApi("src/main.worker.ts", ".worker.log");
  await waitFor(async () => (await fetch(`http://127.0.0.1:${API_PORT}/api/v1/health/ready`)).ok, "api");
  await waitFor(async () => (await fetch(`http://127.0.0.1:${MAIL_HTTP}/api/v1/messages`)).ok, "mailpit");
  const state: StackState = { env, mailpit: `http://127.0.0.1:${MAIL_HTTP}`, pids: [api.pid!, worker.pid!] };
  writeFileSync(STATE_FILE, JSON.stringify(state));
  return state;
}

export function stopContainers() {
  for (const c of [`${PREFIX}-pg`, `${PREFIX}-mail`]) {
    try {
      docker("rm", "-f", c);
    } catch {
      /* not running */
    }
  }
}

export function stopStack() {
  try {
    const s = JSON.parse(readFileSync(STATE_FILE, "utf8")) as StackState;
    for (const pid of s.pids) {
      try {
        process.kill(-pid, "SIGTERM");
      } catch {
        /* already gone */
      }
    }
  } catch {
    /* no state */
  }
  stopContainers();
}

export const loadState = (): StackState => JSON.parse(readFileSync(STATE_FILE, "utf8")) as StackState;
