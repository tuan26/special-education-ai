import type { z } from "zod";
import { ApiError, errorFromResponse } from "./errors";
import { CSRF_HEADER_NAME, readCsrfTokenFromDocument } from "./csrf";

/**
 * Typed fetch client for /api/v1 (T038, FR-017, R-05).
 *
 * - Same-origin only (`/api/v1`, proxied by Next rewrites) with `credentials: "include"`.
 * - Tokens live in HttpOnly cookies set by the API. This module NEVER reads or stores tokens and
 *   never uses localStorage / sessionStorage / IndexedDB / Cache Storage.
 * - Unsafe methods send `X-CSRF-Token` from the readable CSRF cookie.
 * - On `401 access_token_expired` it calls `POST /auth/refresh` once (shared by all concurrent
 *   requests) and retries the original request once.
 */

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface RequestOptions<S extends z.ZodType | undefined = undefined> {
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  /** Zod schema validating the success body. Omit for 204 / ignored bodies. */
  schema?: S;
  signal?: AbortSignal;
}

export interface ApiClientOptions {
  baseUrl?: string;
  fetch?: typeof fetch;
  getCsrfToken?: () => string | undefined;
  /** Called once when the session cannot be refreshed (expired, revoked, reuse detected). */
  onSessionExpired?: () => void;
}

type Result<S> = S extends z.ZodType ? z.output<S> : undefined;

const UNSAFE_METHODS = new Set<HttpMethod>(["POST", "PUT", "PATCH", "DELETE"]);
export const REFRESH_PATH = "/auth/refresh";
/** Endpoints whose 401 means "wrong credentials", not "token expired": never refresh for them. */
const NO_REFRESH_PATHS = new Set([REFRESH_PATH, "/auth/login", "/auth/logout", "/auth/mfa/verify"]);

export function createApiClient(options: ApiClientOptions = {}) {
  const baseUrl = (options.baseUrl ?? "/api/v1").replace(/\/+$/, "");
  const doFetch: typeof fetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const getCsrfToken = options.getCsrfToken ?? readCsrfTokenFromDocument;

  let refreshInFlight: Promise<boolean> | null = null;

  function buildUrl(path: string, query?: RequestOptions["query"]): string {
    const url = `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
    if (!query) return url;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) params.set(key, String(value));
    }
    const qs = params.toString();
    return qs ? `${url}?${qs}` : url;
  }

  function buildInit(method: HttpMethod, body: unknown, signal?: AbortSignal): RequestInit {
    const headers: Record<string, string> = { Accept: "application/json, application/problem+json" };
    const isForm = typeof FormData !== "undefined" && body instanceof FormData;
    // Multipart: the browser sets Content-Type with the boundary.
    if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";
    if (UNSAFE_METHODS.has(method)) {
      const csrf = getCsrfToken();
      if (csrf) headers[CSRF_HEADER_NAME] = csrf;
    }
    const init: RequestInit = {
      method,
      headers,
      credentials: "include",
      cache: "no-store",
      redirect: "error",
    };
    if (body !== undefined) init.body = isForm ? body : JSON.stringify(body);
    if (signal) init.signal = signal;
    return init;
  }

  async function send(
    method: HttpMethod,
    url: string,
    body: unknown,
    signal?: AbortSignal,
  ): Promise<Response> {
    try {
      // The CSRF token is re-read on each attempt: a refresh may rotate it.
      return await doFetch(url, buildInit(method, body, signal));
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      throw new ApiError({ status: 0, code: "network_error" });
    }
  }

  /** Single shared refresh: concurrent callers await the same promise. Resolves true on success. */
  function refreshSession(): Promise<boolean> {
    if (!refreshInFlight) {
      refreshInFlight = (async () => {
        try {
          const response = await send("POST", buildUrl(REFRESH_PATH), undefined);
          // 409: another tab refreshed the same session a moment ago; its new cookies are already set.
          return response.ok || response.status === 409;
        } catch {
          return false;
        }
      })().finally(() => {
        refreshInFlight = null;
      });
    }
    return refreshInFlight;
  }

  async function parseSuccess<S extends z.ZodType | undefined>(
    response: Response,
    schema: S,
  ): Promise<Result<S>> {
    if (!schema || response.status === 204) return undefined as Result<S>;
    let json: unknown;
    try {
      json = await response.json();
    } catch {
      throw new ApiError({ status: response.status, code: "invalid_response" });
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new ApiError({ status: response.status, code: "invalid_response" });
    return parsed.data as Result<S>;
  }

  async function request<S extends z.ZodType | undefined = undefined>(
    method: HttpMethod,
    path: string,
    opts: RequestOptions<S> = {},
  ): Promise<Result<S>> {
    const url = buildUrl(path, opts.query);
    let response = await send(method, url, opts.body, opts.signal);

    if (response.status === 401 && !NO_REFRESH_PATHS.has(path)) {
      const error = await errorFromResponse(response);
      if (error.code !== "access_token_expired") throw error;

      const refreshed = await refreshSession();
      if (!refreshed) {
        options.onSessionExpired?.();
        throw new ApiError({ status: 401, code: "unauthenticated" });
      }
      // Retry exactly once; a second 401 is final.
      response = await send(method, url, opts.body, opts.signal);
      if (response.status === 401) {
        options.onSessionExpired?.();
        throw await errorFromResponse(response);
      }
    }

    if (!response.ok) throw await errorFromResponse(response);
    return parseSuccess(response, opts.schema as S);
  }

  return {
    request,
    get: <S extends z.ZodType | undefined = undefined>(
      path: string,
      opts?: Omit<RequestOptions<S>, "body">,
    ) => request<S>("GET", path, opts),
    post: <S extends z.ZodType | undefined = undefined>(path: string, opts?: RequestOptions<S>) =>
      request<S>("POST", path, opts),
    put: <S extends z.ZodType | undefined = undefined>(path: string, opts?: RequestOptions<S>) =>
      request<S>("PUT", path, opts),
    patch: <S extends z.ZodType | undefined = undefined>(path: string, opts?: RequestOptions<S>) =>
      request<S>("PATCH", path, opts),
    delete: <S extends z.ZodType | undefined = undefined>(path: string, opts?: RequestOptions<S>) =>
      request<S>("DELETE", path, opts),
    /** Exposed for tests and for proactive refresh (e.g. on app resume). */
    refreshSession,
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
