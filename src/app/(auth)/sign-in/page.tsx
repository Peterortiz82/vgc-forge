import { redirect } from "next/navigation";
import AuthForm from "@/components/auth/auth-form";
import { currentUser } from "@/server/session";
import { signInAction } from "../actions";

export const metadata = { title: "Sign in · VGC Forge" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  if (await currentUser()) redirect("/builder");
  const { next } = await searchParams;
  return (
    <main className="auth-wrap">
      <AuthForm mode="sign-in" action={signInAction} next={next} />
    </main>
  );
}
