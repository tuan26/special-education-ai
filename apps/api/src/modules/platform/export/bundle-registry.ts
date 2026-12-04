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
export interface BundleExporter {
  key: string;
  action: Action;
  build(trx: Transaction<DB>, ctx: TenantContext, params: Record<string, string>): AsyncIterable<BundleEntry>;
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
