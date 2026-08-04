"use client";

import Link from "next/link";
import { Library, LogOut } from "lucide-react";
import { signOutAction } from "@/app/(auth)/actions";

/**
 * Header auth controls. Takes the email as a prop so it can sit inside the
 * existing client-rendered topbars without a session context provider. Only
 * rendered on authenticated pages, so an email is always present.
 */
export default function UserMenu({ email }: { email: string }) {
  return (
    <div className="inline-actions">
      <Link className="button-ghost" href="/my-teams">
        <Library size={14} />
        My teams
      </Link>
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
