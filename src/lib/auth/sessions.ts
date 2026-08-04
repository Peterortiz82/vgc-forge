import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import { database } from "@/db/client";
import { sessions, users } from "@/db/schema";

export const SESSION_TTL_DAYS = 30;
const TOKEN_BYTES = 32;

export type SessionUser = {
  id: string;
  email: string;
};

/** Tokens are compared by hash, so the plaintext is never persisted. */
export const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

/**
 * Issues a session for `userId`. The plaintext token is returned once, for the
 * caller to put in a cookie; only its hash reaches the database.
 */
export async function createSession(userId: string): Promise<{
  token: string;
  expiresAt: Date;
}> {
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  const expiresAt = new Date(
    Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
  );
  await database()
    .insert(sessions)
    .values({ userId, tokenHash: hashToken(token), expiresAt });
  return { token, expiresAt };
}

/**
 * Resolves a session token to its user, or undefined when the token is
 * unknown or expired. Expiry is filtered in SQL so a stale row can never
 * authenticate a request.
 */
export async function resolveSession(
  token: string,
): Promise<SessionUser | undefined> {
  if (!token) return undefined;
  const [row] = await database()
    .select({ id: users.id, email: users.email })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(
        eq(sessions.tokenHash, hashToken(token)),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return row;
}

export async function destroySession(token: string): Promise<void> {
  if (!token) return;
  await database()
    .delete(sessions)
    .where(eq(sessions.tokenHash, hashToken(token)));
}

/** Deletes every session for a user — used when changing credentials. */
export async function destroyUserSessions(userId: string): Promise<void> {
  await database().delete(sessions).where(eq(sessions.userId, userId));
}

/** Housekeeping for expired rows; safe to call at any time. */
export async function pruneExpiredSessions(): Promise<void> {
  await database().delete(sessions).where(lt(sessions.expiresAt, new Date()));
}
