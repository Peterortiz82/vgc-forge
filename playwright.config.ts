import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// The setup project talks to Postgres directly, and unlike Next.js the test
// runner does not read .env.local on its own. In CI the variables are already
// in the environment.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const CI = !!process.env.CI;

export default defineConfig({
  testDir: "./tests/e2e",
  // A stray .only must not silently shrink the CI suite.
  forbidOnly: CI,
  retries: CI ? 2 : 0,
  use: { baseURL: "http://127.0.0.1:3000", trace: "on-first-retry" },
  webServer: {
    // CI exercises the production build; locally the dev server is reused.
    command: CI ? "pnpm start" : "pnpm run dev",
    url: "http://127.0.0.1:3000",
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
