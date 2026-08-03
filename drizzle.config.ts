import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      "postgresql://vgc_forge:vgc_forge@localhost:5432/vgc_forge",
  },
  strict: true,
  verbose: true,
});
