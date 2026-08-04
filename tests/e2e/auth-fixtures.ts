import path from "node:path";

/**
 * Shared between the session-seeding setup project and the specs that consume
 * it. Kept out of a *.spec.ts file because Playwright forbids test files from
 * importing one another.
 */
export const E2E_EMAIL = "e2e@vgc-forge.test";
export const E2E_PASSWORD = "e2e-password-1234";
export const STORAGE_STATE = path.join(
  process.cwd(),
  "tests/e2e/.auth/user.json",
);
