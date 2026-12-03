import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from "fastify";
import type { Kysely } from "kysely";
import { buildApp } from "../../src/app.ts";
import type { DB } from "../../src/db/types.ts";
import { registerIdentityJobs } from "../../src/modules/identity/index.ts";
import {
  memoryEmailSender,
  memoryFileStorage,
  memoryJobQueue,
  registerAuditExporter,
  registerAuditJobs,
  registerErrorAlertJob,
  registerExportJobs,
} from "../../src/modules/platform/index.ts";
import { registerTenancyExporter, registerTenancyJobs } from "../../src/modules/tenancy/index.ts";
import { fixedClock } from "../../src/shared/clock.ts";
import { dbAs } from "./db.ts";

export const ORIGIN = "https://app.example.test";
export const TEST_JOB_RING = { current: "v1", keys: { v1: "test-job-signing-key-0123456789abcdef" } };
export const TEST_MFA_RING = {
  current: 1,
  keys: { 1: "test-mfa-key-0123456789abcdef0123456789" } as Record<number, string>,
};

let shared: { platformDb: Kysely<DB>; jobDb: Kysely<DB> } | undefined;
/** Long-lived pools for the platform and worker roles (closed with the test process). */
export function sharedDbs() {
  shared ??= { platformDb: dbAs("app_platform"), jobDb: dbAs("app_job") };
  return shared;
}

/**
 * Real HTTP app on real PostgreSQL, with an injectable clock, an in-memory job queue whose jobs run through
 * the real runJob (app_job role) when drained, and an in-memory email outbox.
 */
export async function createTestApp(
  db: Kysely<DB>,
  start = new Date("2026-12-02T01:00:00Z"),
  opts: {
    logDestination?: NodeJS.WritableStream;
    mfaRing?: { current: number; keys: Record<number, string> };
  } = {},
) {
  const clock = fixedClock(start);
  const { platformDb, jobDb } = sharedDbs();
  const queue = memoryJobQueue();
  const email = memoryEmailSender();
  registerIdentityJobs({ email, appOrigin: ORIGIN, now: () => clock.now() });
  registerTenancyJobs({ email, appOrigin: ORIGIN, now: () => clock.now() });
  const storage = memoryFileStorage();
  registerExportJobs({ storage, now: () => clock.now() });
  registerAuditJobs({ now: () => clock.now() });
  registerErrorAlertJob({ email, to: "vanhanh@example.test", now: () => clock.now() });
  registerTenancyExporter();
  registerAuditExporter();
  const app = buildApp({
    db,
    platformDb,
    jobs: { queue, ring: TEST_JOB_RING },
    mfaRing: opts.mfaRing ?? TEST_MFA_RING,
    files: { storage, signingKey: "test-file-signing-key-0123456789abcdef" },
    config: { APP_ORIGIN: ORIGIN, APP_ENV: "test" },
    clock,
    ...(opts.logDestination ? { logDestination: opts.logDestination } : { logger: false as const }),
  });
  const drain = () => queue.drain({ db: jobDb, ring: TEST_JOB_RING });
  return { app, clock, queue, email, drain, storage };
}

/** Extracts the token from the last link sent to `to`. */
export function linkToken(outbox: { to: string; text: string }[], to: string): string {
  const msg = [...outbox].reverse().find((m) => m.to === to);
  const m = msg?.text.match(/token=([A-Za-z0-9_-]+)/);
  if (!m) throw new Error(`no link for ${to}`);
  return m[1]!;
}

/** Each simulated browser gets its own /24 so throttle state never leaks between tests sharing one DB. */
let ipSeq = 0;
export function randomSourceIp(): string {
  ipSeq += 1;
  return `10.${(process.pid + ipSeq) % 250}.${Math.floor(Math.random() * 250)}.${ipSeq % 250}`;
}

interface StoredCookie {
  value: string;
  path: string;
}

/** Minimal browser-like cookie jar: honours Path and deletion, sends Origin + CSRF header like the web client. */
export class Browser {
  readonly jar = new Map<string, StoredCookie>();
  constructor(
    private readonly app: FastifyInstance,
    public ip = randomSourceIp(),
  ) {}

  cookieHeader(url: string): string {
    return [...this.jar.entries()]
      .filter(([, c]) => url.startsWith(c.path))
      .map(([n, c]) => `${n}=${c.value}`)
      .join("; ");
  }

  /** Like the web client: on 401 access_token_expired, refresh once and retry (unless autoRefresh is off). */
  autoRefresh = true;

  async request(opts: {
    method: InjectOptions["method"];
    url: string;
    payload?: unknown;
    headers?: Record<string, string>;
    csrf?: boolean;
  }): Promise<LightMyRequestResponse> {
    const res = await this.rawRequest(opts);
    if (
      this.autoRefresh &&
      res.statusCode === 401 &&
      !/\/auth\/(refresh|login|logout|mfa\/verify)$/.test(opts.url) &&
      (res.json() as { code?: string }).code === "access_token_expired"
    ) {
      const r = await this.rawRequest({ method: "POST", url: "/api/v1/auth/refresh" });
      if (r.statusCode === 204 || r.statusCode === 409) return this.rawRequest(opts);
    }
    return res;
  }

  async rawRequest(opts: {
    method: InjectOptions["method"];
    url: string;
    payload?: unknown;
    headers?: Record<string, string>;
    csrf?: boolean;
  }): Promise<LightMyRequestResponse> {
    const mutating = opts.method !== "GET" && opts.method !== "HEAD";
    const headers: Record<string, string> = { origin: ORIGIN, ...(opts.headers ?? {}) };
    const cookie = this.cookieHeader(opts.url);
    if (cookie) headers.cookie = cookie;
    const csrf = this.jar.get("__Host-csrf")?.value;
    if (mutating && opts.csrf !== false && csrf) headers["x-csrf-token"] = csrf;
    const res = await this.app.inject({
      method: opts.method,
      url: opts.url,
      headers,
      remoteAddress: this.ip,
      ...(opts.payload !== undefined ? { payload: opts.payload as object } : {}),
    });
    for (const c of res.cookies as {
      name: string;
      value: string;
      path?: string;
      maxAge?: number;
      expires?: Date;
    }[]) {
      const expired =
        c.value === "" ||
        c.maxAge === 0 ||
        (c.expires && c.expires.getTime() < Date.now() - 1000 && c.maxAge === undefined);
      if (expired) this.jar.delete(c.name);
      else this.jar.set(c.name, { value: c.value, path: c.path ?? "/" });
    }
    return res;
  }

  get = (url: string) => this.request({ method: "GET", url });
  post = (url: string, payload?: unknown) => this.request({ method: "POST", url, payload });
  patch = (url: string, payload?: unknown) => this.request({ method: "PATCH", url, payload });
  put = (url: string, payload?: unknown) => this.request({ method: "PUT", url, payload });
  delete = (url: string) => this.request({ method: "DELETE", url });

  async login(identifier: string, password: string, rememberDevice = false) {
    if (!this.jar.has("__Host-csrf")) await this.get("/api/v1/auth/csrf");
    return this.post("/api/v1/auth/login", { identifier, password, rememberDevice });
  }
}
