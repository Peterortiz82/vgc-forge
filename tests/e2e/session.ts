import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { database } from "../../src/db/client";
import { users } from "../../src/db/schema";
import { hashPassword } from "../../src/lib/auth/passwords";
import { createSession } from "../../src/lib/auth/sessions";
import { SESSION_COOKIE } from "../../src/server/session";
import { E2E_PASSWORD } from "./auth-fixtures";

/**
 * A signed-in session of its own, for specs that mutate the locker.
 *
 * Spec files run in parallel workers, so two specs that both save a team to the
 * *same* account race each other — one asserts "one saved team" while the other
 * has just added a second. Seeding a separate account per spec removes the shared
 * state rather than serialising the suite.
 *
 * Written directly to Postgres and handed to Playwright as a cookie, exactly as
 * `global.setup.ts` does, so no test-only authentication path exists in the app.
 */
/**
 * Where a spec's storage state lives. Deterministic so a spec can pass the path
 * to `test.use()` directly and seed it in `beforeAll` — the alternative, a
 * fixture callback, trips `react-hooks/rules-of-hooks`, which reads Playwright's
 * `use` parameter as a React hook.
 */
export const storageStatePath = (slug: string) =>
  path.join(process.cwd(), `tests/e2e/.auth/${slug}.json`);

export async function seedStorageState(slug: string): Promise<string> {
  const email = `e2e-${slug}@vgc-forge.test`;
  // Recreated from scratch so saved teams and battles from a previous run
  // cascade away with the account.
  await database().delete(users).where(eq(users.email, email));
  const [user] = await database()
    .insert(users)
    .values({ email, passwordHash: await hashPassword(E2E_PASSWORD) })
    .returning({ id: users.id });
  const { token, expiresAt } = await createSession(user.id);
  const file = storageStatePath(slug);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(
    file,
    JSON.stringify({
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
    }),
  );
  return file;
}
