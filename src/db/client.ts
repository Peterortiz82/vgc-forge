import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

let singleton: ReturnType<typeof drizzle<typeof schema>> | undefined;
let sqlClient: ReturnType<typeof postgres> | undefined;

export function database() {
  const url = process.env.DATABASE_URL;
  if (!url)
    throw new Error(
      "DATABASE_URL is required for competitive imports and production generation.",
    );
  if (!singleton) {
    sqlClient = postgres(url, {
      max: process.env.NODE_ENV === "production" ? 10 : 1,
      prepare: false,
    });
    singleton = drizzle(sqlClient, { schema });
  }
  return singleton;
}

/** Release the pool in one-shot import and migration processes. */
export async function closeDatabase() {
  if (sqlClient) await sqlClient.end();
  sqlClient = undefined;
  singleton = undefined;
}
