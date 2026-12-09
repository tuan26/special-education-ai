/** `pnpm db:seed:synthetic` — prints demo accounts (synthetic only). */
import { keyRings } from "../../config/keys.ts";
import { loadConfig } from "../../config/index.ts";
import { createMigratorDb } from "../migrator.ts";
import type { Kysely } from "kysely";
import type { DB } from "../types.ts";
import { DEMO_PASSWORD, seedSynthetic } from "../seed/synthetic.ts";
import { seedStudentsSynthetic, STUDENTS_SEED_ORG } from "../seed/students-synthetic.ts";

const config = loadConfig();
const owner = createMigratorDb({
  host: config.DATABASE_HOST,
  port: config.DATABASE_PORT,
  database: config.DATABASE_NAME,
  user: "app_migrator",
  password: config.DB_MIGRATOR_PASSWORD,
}) as unknown as Kysely<DB>;
try {
  const r = await seedSynthetic(owner, { appEnv: config.APP_ENV, mfaRing: keyRings(config).mfa });
  console.log(`Đã tạo dữ liệu giả lập: ${r.organizations.join(", ")}`);
  console.log(`Mật khẩu chung của mọi tài khoản demo: ${DEMO_PASSWORD}`);
  console.table(
    r.accounts.map((a) => ({
      "Vai trò": a.role,
      "Đăng nhập": a.login,
      "Tổ chức": a.org,
      "Khóa MFA (nhập vào app xác thực)": a.mfaSecret ?? "",
    })),
  );
  // 002 (T037): deterministic synthetic children (≥ 140 in 7 branches) in a separate synthetic organization.
  const kids = await seedStudentsSynthetic(owner, { appEnv: config.APP_ENV });
  console.log(`Đã tạo ${kids.students} trẻ giả lập trong ${STUDENTS_SEED_ORG} (mật khẩu như trên).`);
  console.table(
    kids.accounts.map((a) => ({ "Vai trò": a.role, "Đăng nhập": a.login, "Chi nhánh": a.branch })),
  );
  // Machine-readable line for test tooling (synthetic accounts only).
  if (process.env.SEED_JSON === "1") console.log(`SEED_RESULT ${JSON.stringify(r.accounts)}`);
  console.log("Mã khôi phục MFA demo: DEMORECOVERY00 … DEMORECOVERY09 (dùng được một lần mỗi mã).");
  console.log("Mã khôi phục tài khoản (tài khoản tên đăng nhập) demo: DEMOACCOUNT0 … DEMOACCOUNT4.");
} finally {
  await owner.destroy();
}
