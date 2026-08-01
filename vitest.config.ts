import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    // The original file is an unreadable sparse filesystem entry; coverage lives
    // in domain-restored.test.ts until the workspace volume can be repaired.
    exclude: ["tests/domain.test.ts"],
  },
});
