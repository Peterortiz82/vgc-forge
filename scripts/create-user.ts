import { eq } from "drizzle-orm";
import { closeDatabase, database } from "../src/db/client";
import { users } from "../src/db/schema";
import { credentialsSchema, normalizeEmail } from "../src/lib/auth/accounts";
import { hashPassword } from "../src/lib/auth/passwords";
import { destroyUserSessions } from "../src/lib/auth/sessions";
import { argument, flag } from "./lib/args";

/**
 * Creates or resets an account directly, bypassing the invite code. This is the
 * operator escape hatch: seeding the first account, and resetting a password
 * (there is no self-service reset flow).
 *
 *   pnpm create:user --email me@example.com --password 'at-least-ten'
 *   pnpm create:user --email me@example.com --password 'new-password' --reset
 */
async function main() {
  const email = argument("--email");
  const password = argument("--password");
  const reset = flag("--reset");
  if (!email || !password)
    throw new Error(
      "Usage: pnpm create:user --email <email> --password <password> [--reset]",
    );

  const parsed = credentialsSchema.safeParse({ email, password });
  if (!parsed.success)
    throw new Error(
      parsed.error.issues.map((issue) => issue.message).join(" "),
    );

  const normalized = normalizeEmail(parsed.data.email);
  const passwordHash = await hashPassword(parsed.data.password);
  const [existing] = await database()
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalized))
    .limit(1);

  if (existing && !reset)
    throw new Error(
      `${normalized} already exists. Pass --reset to set a new password.`,
    );

  if (existing) {
    await database()
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, existing.id));
    // A password change must not leave old sessions usable.
    await destroyUserSessions(existing.id);
    console.log(
      JSON.stringify({
        event: "user_password_reset",
        id: existing.id,
        email: normalized,
        sessionsRevoked: true,
      }),
    );
    return;
  }

  const [created] = await database()
    .insert(users)
    .values({ email: normalized, passwordHash })
    .returning({ id: users.id, email: users.email });
  console.log(
    JSON.stringify({
      event: "user_created",
      id: created.id,
      email: created.email,
    }),
  );
}

main()
  .catch((error) => {
    console.error(
      JSON.stringify({
        event: "create_user_failed",
        reason: error instanceof Error ? error.message : String(error),
      }),
    );
    process.exitCode = 1;
  })
  .finally(closeDatabase);
