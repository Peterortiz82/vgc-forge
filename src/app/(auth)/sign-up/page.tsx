import { redirect } from "next/navigation";
import AuthForm from "@/components/auth/auth-form";
import { currentUser } from "@/server/session";
import { signUpAction } from "../actions";

export const metadata = { title: "Create an account · VGC Forge" };

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  if (await currentUser()) redirect("/builder");
  const { next } = await searchParams;
  return (
    <main className="auth-wrap">
      <AuthForm mode="sign-up" action={signUpAction} next={next} />
    </main>
  );
}
