import pino, { type Logger } from "pino";

/**
 * Structured logger (T032, FR-029, FR-032a). Only allow-listed fields are emitted; request/response
 * bodies, cookies, authorization headers, tokens and codes are never logged.
 */
export const REDACT_PATHS = [
  "req.headers.cookie",
  "req.headers.authorization",
  "req.headers['x-csrf-token']",
  "res.headers['set-cookie']",
  "*.password",
  "*.newPassword",
  "*.currentPassword",
  "*.token",
  "*.code",
  "*.recoveryCode",
  "*.resetCode",
  "*.secret",
];

const SENSITIVE_KEY = /pass(word)?|token|secret|cookie|authorization|code|otp|hash/i;

/** Defensive scrub for ad-hoc objects passed to the logger or error reporter. */
export function scrub(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value))
    out[k] = SENSITIVE_KEY.test(k) ? "[redacted]" : scrub(v, depth + 1);
  return out;
}

export function createLogger(
  level = process.env.LOG_LEVEL ?? "info",
  destination?: NodeJS.WritableStream,
): Logger {
  const options = {
    level,
    redact: { paths: REDACT_PATHS, censor: "[redacted]" },
    serializers: {
      req: (req: { id?: string; method?: string; routeOptions?: { url?: string } }) => ({
        id: req.id,
        method: req.method,
        route: req.routeOptions?.url,
      }),
      res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
      err: (err: Error) => ({ type: err.name, message: String(scrub(err.message)) }),
    },
  };
  return destination ? pino(options, destination as pino.DestinationStream) : pino(options);
}
