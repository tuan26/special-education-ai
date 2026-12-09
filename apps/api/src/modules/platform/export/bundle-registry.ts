import type { Readable } from "node:stream";
import type { Transaction } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { Action, TenantContext } from "../../authz/index.ts";

/** ZIP bundle exporters (002 contract change #4, T032). Kept apart from bundle.ts so export.ts can look up actions. */
export interface BundleEntry {
  /** Path inside the archive: relative, `[A-Za-z0-9._-]` segments separated by `/`, no `..`. */
  path: string;
  content: Buffer | Readable;
}
/** Child named by a single-child bundle (002 T155, migration 0028) and the levels the bundle was requested with. */
export interface BundleSubject {
  studentId: string | null;
  levels: readonly string[] | null;
}
export interface BundleExporter {
  key: string;
  action: Action;
  build(trx: Transaction<DB>, ctx: TenantContext, params: Record<string, string>): AsyncIterable<BundleEntry>;
  /**
   * Single-child bundles: re-checked against THAT child at every download (link issue and file read), in a tenant
   * transaction carrying the requester's active role. A bundle exporter with this hook requires a subject when
   * requested; a missing reference must be refused (fail closed).
   */
  canDownload?(trx: Transaction<DB>, ctx: TenantContext, subject: BundleSubject): Promise<boolean>;
}

const bundleExporters = new Map<string, BundleExporter>();
export function registerBundleExporter(def: BundleExporter): void {
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(def.key))
    throw new Error(`invalid bundle key ${def.key}`);
  bundleExporters.set(def.key, def);
}
export function getBundleExporter(key: string): BundleExporter | undefined {
  return bundleExporters.get(key);
}
export function bundleExporterAction(key: string): Action | undefined {
  return bundleExporters.get(key)?.action;
}
/** Tests only. */
export function TEST_ONLY_resetBundleExporters(): void {
  bundleExporters.clear();
}
