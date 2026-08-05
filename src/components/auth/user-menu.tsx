"use client";

import { LogOut } from "lucide-react";
import { signOutAction } from "@/app/(auth)/actions";

/**
 * Header auth controls. Takes the email as a prop so it can sit inside the
 * client-rendered topbar without a session context provider. Only rendered on
 * authenticated pages, so an email is always present. Section navigation lives
 * in AppNav, so this is just identity and sign-out.
 */
export default function UserMenu({ email }: { email: string }) {
  return (
    <div className="inline-actions">
      <span className="header-meta auth-identity" title={email}>
        {email}
      </span>
      <form action={signOutAction}>
        <button className="button-ghost" type="submit">
          <LogOut size={14} />
          Sign out
        </button>
      </form>
    </div>
  );
}
