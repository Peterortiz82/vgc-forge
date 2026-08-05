import { notFound } from "next/navigation";
import AppNav from "@/components/shell/app-nav";
import BattleClient from "@/components/arena/battle-client";
import { getBattle } from "@/lib/user/battles";
import { requireUser } from "@/server/session";

export const metadata = { title: "Battle · VGC Forge" };

export default async function BattlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser(`/arena/${id}`);
  // Existence is checked server-side so a bad id 404s rather than showing an
  // empty board that fails on its first fetch.
  const battle = await getBattle(user.id, id);
  if (!battle) notFound();
  return (
    <div className="app-shell">
      <AppNav email={user.email} />
      <main className="builder-wrap">
        <BattleClient battleId={id} />
      </main>
    </div>
  );
}
