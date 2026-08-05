import AppNav from "@/components/shell/app-nav";
import ArenaSetup from "@/components/arena/arena-setup";
import { activeFormat } from "@/data/formats";
import { loadDatabaseSnapshot } from "@/lib/competitive/database-snapshot";
import { pickedTeamSize } from "@/lib/arena/engine";
import { opponentChoices } from "@/lib/arena/opponents";
import { listBattles, listScenarios } from "@/lib/user/battles";
import { listGeneratedTeams, teamLabel } from "@/lib/user/teams";
import { requireUser } from "@/server/session";

export const metadata = { title: "Arena · VGC Forge" };

export default async function ArenaPage({
  searchParams,
}: {
  searchParams: Promise<{ team?: string }>;
}) {
  const user = await requireUser("/arena");
  const { team } = await searchParams;
  const snapshot = await loadDatabaseSnapshot(activeFormat.id);
  const datasetId = snapshot?.datasets[0]?.id;

  const [teams, battles, puzzles] = await Promise.all([
    listGeneratedTeams(user.id),
    listBattles(user.id),
    datasetId ? listScenarios(user.id, datasetId) : Promise.resolve([]),
  ]);

  return (
    <div className="app-shell">
      <AppNav email={user.email} />
      <main className="builder-wrap">
        <div className="page-intro">
          <div>
            <p className="eyebrow">PRACTICE ARENA · {activeFormat.game}</p>
            <h1>Play the games you are preparing for.</h1>
            <p>
              Real Regulation M-B doubles against an AI, run by the same
              simulator that validates your teams. Team preview with open
              sheets, bring four, exact damage on every move button — and a
              graded decision before the first turn.
            </p>
          </div>
        </div>
        {!snapshot ? (
          <div className="card card-pad empty-state">
            <p>
              The arena needs a verified Champions dataset — opponent teams and
              every damage number come from it. Run{" "}
              <code>pnpm sync:champions-data</code> and reload.
            </p>
          </div>
        ) : (
          <ArenaSetup
            formatId={activeFormat.id}
            minimumTeamSize={pickedTeamSize(activeFormat.id)}
            preselectedTeamId={team}
            savedTeams={teams.map((entry) => ({
              id: entry.id,
              label: teamLabel(entry),
              members: [],
            }))}
            metaRanks={opponentChoices(snapshot, 10)}
            battles={battles.map((entry) => ({
              ...entry,
              createdAt: entry.createdAt.toISOString(),
            }))}
            puzzles={puzzles.map((entry) => ({
              id: entry.id,
              label: entry.label,
              difficulty: entry.difficulty,
              turn: entry.turn,
              generated: entry.sourceBattleId === null,
            }))}
          />
        )}
      </main>
    </div>
  );
}
