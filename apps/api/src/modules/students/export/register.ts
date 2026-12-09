import { registerBundleExporter, registerExporter, type FileStorage } from "../../platform/index.ts";
import { fullBundleExporter } from "./bundle.ts";
import { LIST_EXPORTERS } from "./list-exporters.ts";
import { PSEUDONYMIZED_EXPORTER } from "./pseudonymized.ts";

/**
 * Registers the 002 exporters in the 001 export frame (FR-068, Constitution XIII): the six list exporters, the
 * pseudonymized exporter and the full bundle of one child (needs the file storage for the original files). Called by
 * the API and worker entry points (startup.ts) and by tests.
 */
export function registerStudentExporters(deps: { storage: FileStorage | null; now?: () => Date }): void {
  for (const e of LIST_EXPORTERS) registerExporter(e);
  registerExporter(PSEUDONYMIZED_EXPORTER);
  registerBundleExporter(fullBundleExporter({ storage: deps.storage, now: deps.now ?? (() => new Date()) }));
}
