"use client";

import { useActionState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { AuthFormState } from "@/app/(auth)/actions";

type Mode = "sign-in" | "sign-up";

const copy = {
  "sign-in": {
    eyebrow: "WELCOME BACK",
    heading: "Sign in",
    submit: "Sign in",
    alternate: "Need an account?",
    alternateHref: "/sign-up",
    alternateLabel: "Create one",
  },
  "sign-up": {
    eyebrow: "INVITE ONLY",
    heading: "Create your account",
    submit: "Create account",
    alternate: "Already registered?",
    alternateHref: "/sign-in",
    alternateLabel: "Sign in",
  },
} as const;

export default function AuthForm({
  mode,
  action,
  next,
}: {
  mode: Mode;
  action: (state: AuthFormState, formData: FormData) => Promise<AuthFormState>;
  next?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const text = copy[mode];
  return (
    <form className="auth-card card" action={formAction}>
      <div className="card-pad">
        <p className="eyebrow">{text.eyebrow}</p>
        <h1 className="auth-heading">{text.heading}</h1>
        {mode === "sign-up" ? (
          <p className="auth-copy">
            Saving teams needs an account. Ask whoever runs this Forge for the
            invite code.
          </p>
        ) : (
          <p className="auth-copy">
            Sign in to save generated teams and keep your builder preferences
            across devices.
          </p>
        )}
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <label className="field auth-field">
          <span className="tiny-label">Email</span>
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={state.email ?? ""}
          />
        </label>
        <label className="field auth-field">
          <span className="tiny-label">Password</span>
          <input
            name="password"
            type="password"
            autoComplete={
              mode === "sign-up" ? "new-password" : "current-password"
            }
            required
            minLength={10}
          />
        </label>
        {mode === "sign-up" ? (
          <label className="field auth-field">
            <span className="tiny-label">Invite code</span>
            <input name="inviteCode" type="text" required />
          </label>
        ) : null}
        {state.error ? (
          <p className="auth-error" role="alert">
            {state.error}
          </p>
        ) : null}
        <button className="primary-button auth-submit" disabled={pending}>
          {pending ? "Working…" : text.submit} <ArrowRight size={18} />
        </button>
        <p className="auth-alternate">
          {text.alternate}{" "}
          <Link href={text.alternateHref} className="text-link">
            {text.alternateLabel}
          </Link>
        </p>
      </div>
    </form>
  );
}
