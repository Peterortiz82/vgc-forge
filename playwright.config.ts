import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// The setup project talks to Postgres directly, and unlike Next.js the test
// runner does not read .env.local on its own. In CI the variables are already
// in the environment.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const CI = !!process.env.CI;

/**
 * Next picks a free port when the default is taken, which leaves Playwright
 * waiting on a URL nothing is serving. Honouring PORT lets the suite run on a
 * machine that already has something on 3000; CI keeps the default.
 */
const PORT = process.env.PORT ?? "3000";
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  // A stray .only must not silently shrink the CI suite.
  forbidOnly: CI,
  retries: CI ? 2 : 0,
  use: { baseURL: BASE_URL, trace: "on-first-retry" },
  /**
   * Longer than the 5s default. Several pages now do real work per request — the
   * simulator computes damage for every move button, and building an arena
   * opponent runs the generator and the team validator — and the suite drives a
   * single dev server from four parallel workers.
   */
  expect: { timeout: 15_000 },
  webServer: {
    // CI exercises the production build; locally the dev server is reused.
    command: CI ? `pnpm start --port ${PORT}` : `pnpm run dev --port ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: !CI,
    timeout: 120_000,
  },
  projects: [
    { name: "setup", testMatch: /global\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
    },
  ],
});
