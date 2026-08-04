import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  SESSION_TTL_DAYS,
  destroySession,
  resolveSession,
  type SessionUser,
} from "@/lib/auth/sessions";

export const SESSION_COOKIE = "vgc_session";

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
} as const;

export async function setSessionCookie(token: string, expiresAt: Date) {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    ...cookieOptions,
    expires: expiresAt,
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
  });
}

/** Clears the cookie and deletes the server-side row, so the token is dead. */
export async function clearSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await destroySession(token);
  store.delete(SESSION_COOKIE);
}

/**
 * The signed-in user for this request, or undefined. Memoized per request so
 * several components can call it without repeating the session lookup.
 */
export const currentUser = cache(async (): Promise<SessionUser | undefined> => {
  if (!process.env.DATABASE_URL) return undefined;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return undefined;
  return resolveSession(token);
});

/** For server components: redirects to sign-in instead of returning. */
export async function requireUser(returnTo?: string): Promise<SessionUser> {
  const user = await currentUser();
  if (!user)
    redirect(
      returnTo ? `/sign-in?next=${encodeURIComponent(returnTo)}` : "/sign-in",
    );
  return user;
}

/**
 * For route handlers: returns the user, or a 401 Response to return directly.
 * Callers check with `"error" in result`.
 */
export async function requireUserApi(): Promise<
  { user: SessionUser } | { error: Response }
> {
  const user = await currentUser();
  if (!user)
    return {
      error: Response.json({ error: "Sign in required." }, { status: 401 }),
    };
  return { user };
}
