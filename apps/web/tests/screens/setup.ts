import { rmSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startStack } from "../full/stack";

/** Fresh stack and fresh seed for every screenshot run (the cached demo MFA secrets belong to one database). */
export default async function setup() {
  rmSync(join(ROOT, "apps/web/tests/full/.seed.json"), { force: true });
  await startStack();
}
