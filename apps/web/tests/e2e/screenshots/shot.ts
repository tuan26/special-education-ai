import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import type { Page, TestInfo } from "@playwright/test";

const ROOT = fileURLToPath(new URL("../../../../../", import.meta.url));

/**
 * Saves docs/screenshots/002/<group>/<project>-<name>.png. Phones: exactly the visible screen (bottom bar in place);
 * `full` adds the whole page. Desktop: always the whole page.
 */
export async function shot(
  page: Page,
  info: TestInfo,
  group: string,
  name: string,
  opts: { full?: boolean; dialog?: boolean; modal?: boolean } = {},
) {
  const dir = join(ROOT, "docs/screenshots/002", group);
  mkdirSync(dir, { recursive: true });
  // An open modal hides the page (aria-hidden), so wait for the dialog instead of the page heading.
  if (opts.dialog) await page.getByRole("alertdialog").waitFor();
  else if (opts.modal) await page.getByRole("dialog").first().waitFor();
  else await page.getByRole("heading", { level: 1 }).first().waitFor();
  await page.waitForTimeout(400);
  const project = info.project.name;
  const mobile = project.startsWith("mobile");
  await page.screenshot({ path: join(dir, `${project}-${name}.png`), fullPage: !mobile });
  if (mobile && opts.full)
    await page.screenshot({ path: join(dir, `${project}-${name}-ca-trang.png`), fullPage: true });
}
