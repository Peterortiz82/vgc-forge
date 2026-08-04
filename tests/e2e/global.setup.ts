import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test as setup } from "@playwright/test";
import { eq } from "drizzle-orm";
import { closeDatabase, database } from "../../src/db/client";
import { users } from "../../src/db/schema";
import { hashPassword } from "../../src/lib/auth/passwords";
import { createSession } from "../../src/lib/auth/sessions";
import { SESSION_COOKIE } from "../../src/server/session";
import { E2E_EMAIL, E2E_PASSWORD, STORAGE_STATE } from "./auth-fixtures";

/**
 * Seeds a signed-in session by writing directly to Postgres and handing
 * Playwright the resulting cookie. Doing it this way means no test-only
 * authentication path has to exist in the application itself.
 */
setup("seed an authenticated session", async () => {
  // Recreate from scratch so saved teams from a previous run cascade away.
  await database().delete(users).where(eq(users.email, E2E_EMAIL));
  const [user] = await database()
    .insert(users)
    .values({
      email: E2E_EMAIL,
      passwordHash: await hashPassword(E2E_PASSWORD),
    })
    .returning({ id: users.id });
  const { token, expiresAt } = await createSession(user.id);
  await mkdir(path.dirname(STORAGE_STATE), { recursive: true });
  await writeFile(
    STORAGE_STATE,
    JSON.stringify(
      {
        cookies: [
          {
            name: SESSION_COOKIE,
            value: token,
            domain: "127.0.0.1",
            path: "/",
            expires: Math.floor(expiresAt.getTime() / 1000),
            httpOnly: true,
            secure: false,
            sameSite: "Lax",
          },
        ],
        origins: [],
      },
      null,
      2,
    ),
  );
  await closeDatabase();
});
