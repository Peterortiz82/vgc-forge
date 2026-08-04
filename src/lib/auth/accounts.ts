import { timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { database } from "@/db/client";
import { users } from "@/db/schema";
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from "./passwords";
import type { SessionUser } from "./sessions";

const UNIQUE_VIOLATION = "23505";

export const emailSchema = z
  .string()
  .trim()
  .min(3)
  .max(200)
  .email("Enter a valid email address.");

/**
 * Ten characters with no composition rules: length is what matters, and
 * arbitrary symbol requirements push people toward weaker, harder-to-type
 * passwords.
 */
export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(200, "Use at most 200 characters.");

export const credentialsSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const registrationSchema = credentialsSchema.extend({
  inviteCode: z.string().min(1, "An invite code is required."),
});

export type AuthResult =
  { ok: true; user: SessionUser } | { ok: false; error: string };

/** Emails are stored lowercased so sign-in is case-insensitive. */
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/**
 * Drizzle wraps driver errors in a DrizzleQueryError, so the Postgres SQLSTATE
 * lives on `cause` rather than the thrown error itself. Walk the chain.
 */
export function hasErrorCode(error: unknown, code: string): boolean {
  let current = error;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    if (typeof current !== "object") return false;
    if ((current as { code?: unknown }).code === code) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

const codesMatch = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/**
 * Registers a new account, gated by SIGNUP_CODE. Sign-up is invite-only
 * because the deployed app sits on a public URL.
 */
export async function registerUser(input: {
  email: string;
  password: string;
  inviteCode: string;
}): Promise<AuthResult> {
  const parsed = registrationSchema.safeParse(input);
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    return { ok: false, error: issue?.message ?? "Invalid details." };
  }
  const expectedCode = process.env.SIGNUP_CODE;
  if (!expectedCode)
    return {
      ok: false,
      error: "Sign-up is closed because SIGNUP_CODE is not configured.",
    };
  if (!codesMatch(parsed.data.inviteCode.trim(), expectedCode))
    return { ok: false, error: "That invite code is not valid." };

  const email = normalizeEmail(parsed.data.email);
  const passwordHash = await hashPassword(parsed.data.password);
  try {
    const [created] = await database()
      .insert(users)
      .values({ email, passwordHash })
      .returning({ id: users.id, email: users.email });
    return { ok: true, user: created };
  } catch (error) {
    if (hasErrorCode(error, UNIQUE_VIOLATION))
      return { ok: false, error: "That email is already registered." };
    throw error;
  }
}

/**
 * Verifies credentials. When no account matches we still run a full password
 * verification against a dummy hash, so response timing does not disclose
 * which emails are registered.
 */
export async function authenticate(input: {
  email: string;
  password: string;
}): Promise<AuthResult> {
  const parsed = credentialsSchema.safeParse(input);
  const failure = { ok: false, error: "Incorrect email or password." } as const;
  if (!parsed.success) {
    await verifyPassword("", DUMMY_PASSWORD_HASH);
    return failure;
  }
  const [found] = await database()
    .select({
      id: users.id,
      email: users.email,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.email, normalizeEmail(parsed.data.email)))
    .limit(1);
  const valid = await verifyPassword(
    parsed.data.password,
    found?.passwordHash ?? DUMMY_PASSWORD_HASH,
  );
  if (!found || !valid) return failure;
  return { ok: true, user: { id: found.id, email: found.email } };
}
