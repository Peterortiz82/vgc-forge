"use server";

import { redirect } from "next/navigation";
import { authenticate, registerUser } from "@/lib/auth/accounts";
import { createSession } from "@/lib/auth/sessions";
import { clearSession, setSessionCookie } from "@/server/session";

export type AuthFormState = { error?: string; email?: string };

/**
 * Only same-origin relative paths are honoured, so a crafted `next` parameter
 * cannot turn the sign-in page into an open redirect.
 */
const safeNext = (value: FormDataEntryValue | null) => {
  if (typeof value !== "string") return "/builder";
  if (!value.startsWith("/") || value.startsWith("//")) return "/builder";
  return value;
};

const field = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

export async function signInAction(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = field(formData, "email");
  const result = await authenticate({
    email,
    password: field(formData, "password"),
  });
  if (!result.ok) return { error: result.error, email };
  const { token, expiresAt } = await createSession(result.user.id);
  await setSessionCookie(token, expiresAt);
  redirect(safeNext(formData.get("next")));
}

export async function signUpAction(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = field(formData, "email");
  const result = await registerUser({
    email,
    password: field(formData, "password"),
    inviteCode: field(formData, "inviteCode"),
  });
  if (!result.ok) return { error: result.error, email };
  const { token, expiresAt } = await createSession(result.user.id);
  await setSessionCookie(token, expiresAt);
  redirect(safeNext(formData.get("next")));
}

export async function signOutAction() {
  await clearSession();
  redirect("/");
}
