/**
 * One-time role bootstrap CLI (T020). Uses the administrative connection POSTGRES_SUPERUSER /
 * POSTGRES_SUPERUSER_PASSWORD only for this step; the application never connects with it.
 */
import { bootstrapRoles } from "../bootstrap.ts";

const need = (name: string): string => {
  const v = process.env[name];
  if (!v) throw new Error(`missing ${name}`);
  return v;
};
const database = process.env.DATABASE_NAME ?? "sea";
await bootstrapRoles(
  {
    host: process.env.DATABASE_HOST ?? "127.0.0.1",
    port: Number(process.env.DATABASE_PORT ?? 5432),
    database,
    user: process.env.POSTGRES_SUPERUSER ?? "postgres",
    password: need("POSTGRES_SUPERUSER_PASSWORD"),
  },
  database,
  {
    migrator: need("DB_MIGRATOR_PASSWORD"),
    appUser: need("DB_APP_USER_PASSWORD"),
    appJob: need("DB_APP_JOB_PASSWORD"),
    appPlatform: need("DB_APP_PLATFORM_PASSWORD"),
  },
);
console.log("bootstrap roles: ok");
