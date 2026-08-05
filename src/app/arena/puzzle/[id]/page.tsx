import { notFound } from "next/navigation";
import AppNav from "@/components/shell/app-nav";
import PuzzleClient from "@/components/arena/puzzle-client";
import { getScenario } from "@/lib/user/battles";
import { requireUser } from "@/server/session";

export const metadata = { title: "Puzzle · VGC Forge" };

export default async function PuzzlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser(`/arena/puzzle/${id}`);
  const scenario = await getScenario(user.id, id);
  if (!scenario) notFound();
  return (
    <div className="app-shell">
      <AppNav email={user.email} />
      <main className="builder-wrap">
        <PuzzleClient puzzleId={id} />
      </main>
    </div>
  );
}
