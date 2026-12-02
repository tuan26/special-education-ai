/** Connection info for the throwaway test database. Test-only passwords; never used elsewhere. */
export interface DbInfo {
  host: string;
  port: number;
  database: string;
  adminUser: string;
  adminPassword: string;
}

export const TEST_PASSWORDS = {
  migrator: "test-migrator-password",
  appUser: "test-app-user-password",
  appJob: "test-app-job-password",
  appPlatform: "test-app-platform-password",
} as const;

declare module "vitest" {
  export interface ProvidedContext {
    db: DbInfo;
  }
}
