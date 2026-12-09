import pg from "pg";

/**
 * A pg pool that survives the server terminating an idle client (PostgreSQL restart or failover,
 * pg_terminate_backend, DROP DATABASE … FORCE). pg emits "error" on the pool for such a client; without a listener
 * that is an unhandled error that stops the process. The pool already discards the client and the next query opens
 * a new one, so the listener only reports the error code (never the message, which can carry query text).
 */
export function newPool(config: pg.PoolConfig, onIdleError?: (code: string) => void): pg.Pool {
  const pool = new pg.Pool(config);
  pool.on("error", (err: Error & { code?: string }) => onIdleError?.(err.code ?? "unknown"));
  return pool;
}
