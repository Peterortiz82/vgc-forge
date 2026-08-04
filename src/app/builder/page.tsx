import Builder from "@/components/builder/builder";
import { requireUser } from "@/server/session";

export default async function BuilderPage() {
  const user = await requireUser("/builder");
  return <Builder userEmail={user.email} />;
}
