"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Puzzle, Swords, Wand2 } from "lucide-react";
import { AI_LEVELS, type AiLevel } from "@/lib/arena/types";
import { useTeamStore } from "@/store/team-store";

/**
 * Arena setup: your team, an opponent, and how hard the opponent thinks.
 *
 * Everything is resolved server-side on submit — the client only picks. The team
 * can come from the locker or from whatever is currently in the builder, so the
 * arena is reachable from both halves of the app.
 */

export type SavedTeamOption = {
  id: string;
  label: string;
  members: string[];
};

export type MetaRankOption = {
  rank: number;
  displayName: string;
  usage: number;
};

export type BattleRow = {
  id: string;
  opponentLabel: string;
  aiLevel: string;
  status: string;
  turn: number;
  result: string | null;
  createdAt: string;
};

export type PuzzleRow = {
  id: string;
  label: string;
  difficulty: string;
  turn: number;
  generated: boolean;
};

export default function ArenaSetup({
  formatId,
  savedTeams,
  metaRanks,
  battles,
  puzzles,
  preselectedTeamId,
  minimumTeamSize,
}: {
  formatId: string;
  savedTeams: SavedTeamOption[];
  metaRanks: MetaRankOption[];
  battles: BattleRow[];
  puzzles: PuzzleRow[];
  preselectedTeamId?: string;
  minimumTeamSize: number;
}) {
  const router = useRouter();
  const builderSlots = useTeamStore((state) => state.slots);
  const builderCatalog = useTeamStore((state) => state.catalog);
  const [teamChoice, setTeamChoice] = useState<string>(
    preselectedTeamId ?? savedTeams[0]?.id ?? "builder",
  );
  const [rank, setRank] = useState(metaRanks[0]?.rank ?? 1);
  const [level, setLevel] = useState<AiLevel>("coach");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  // The builder's current team is only offerable when its profiles are hydrated,
  // because the arena needs real display names and sets, not persisted ids.
  const builderTeam = builderSlots.flatMap((slot) => {
    const profile = builderCatalog.find(
      (entry) => entry.speciesId === slot.speciesId,
    );
    if (!profile) return [];
    return [
      {
        speciesId: slot.speciesId,
        displayName: profile.displayName,
        set: slot.set as unknown as Record<string, unknown>,
      },
    ];
  });
  const builderUsable = builderTeam.length >= minimumTeamSize;

  const start = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const body: Record<string, unknown> = {
        format: formatId,
        aiLevel: level,
        opponent: { source: "meta-rank", rank },
      };
      if (teamChoice === "builder") body.team = builderTeam;
      else body.teamId = teamChoice;
      const response = await fetch("/api/vgc/arena", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as { id?: string; error?: string };
      if (!response.ok || !data.id)
        throw new Error(data.error ?? "Could not start a battle.");
      router.push(`/arena/${data.id}`);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not start a battle.",
      );
      setBusy(false);
    }
  };

  const generatePuzzles = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch("/api/vgc/scenarios", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ format: formatId, count: 3 }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok)
        throw new Error(data.error ?? "Could not make puzzles.");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not make puzzles.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="arena-setup-grid">
      <div className="card card-pad">
        <div className="section-heading">
          <h2>Start a battle</h2>
        </div>

        <label className="field">
          <span>Your team</span>
          <select
            value={teamChoice}
            onChange={(event) => setTeamChoice(event.target.value)}
          >
            {savedTeams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.label}
              </option>
            ))}
            <option value="builder" disabled={!builderUsable}>
              {builderUsable
                ? `Current builder team (${builderTeam.length})`
                : `Current builder team — needs ${minimumTeamSize}+ hydrated slots`}
            </option>
          </select>
        </label>

        <label className="field">
          <span>Opponent</span>
          <select
            value={rank}
            onChange={(event) => setRank(Number(event.target.value))}
          >
            {metaRanks.map((option) => (
              <option key={option.rank} value={option.rank}>
                #{option.rank} {option.displayName} core ·{" "}
                {(option.usage * 100).toFixed(1)}% usage
              </option>
            ))}
          </select>
        </label>

        <fieldset className="level-fieldset">
          <legend className="tiny-label">Opponent skill</legend>
          {AI_LEVELS.map((option) => (
            <label
              key={option.id}
              className={`level-option${level === option.id ? " active" : ""}`}
            >
              <input
                type="radio"
                name="ai-level"
                value={option.id}
                checked={level === option.id}
                onChange={() => setLevel(option.id)}
              />
              <span>
                <strong>{option.label}</strong>
                <em>{option.description}</em>
              </span>
            </label>
          ))}
        </fieldset>

        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <div className="set-actions">
          <button className="primary-button" disabled={busy} onClick={start}>
            <Swords size={14} />
            {busy ? "Building the battle…" : "Enter the arena"}
          </button>
        </div>
        <p className="usage-help">
          Opponent teams are assembled by the same generator that builds yours,
          anchored on the meta rank you choose. They are plausible teams built
          from what the ladder runs — not team lists anyone actually brought.
        </p>
      </div>

      <div className="arena-side">
        <div className="card card-pad">
          <div className="section-heading">
            <h2>Puzzles</h2>
            <button
              className="button-ghost"
              disabled={busy}
              onClick={generatePuzzles}
            >
              <Wand2 size={13} /> Generate
            </button>
          </div>
          {puzzles.length === 0 ? (
            <p className="usage-help">
              No puzzles yet. Generate a few, or save any turn of a finished
              battle as one.
            </p>
          ) : (
            <ul className="puzzle-list">
              {puzzles.slice(0, 8).map((puzzle) => (
                <li key={puzzle.id}>
                  <Link href={`/arena/puzzle/${puzzle.id}`}>
                    <span className={`difficulty ${puzzle.difficulty}`}>
                      {puzzle.difficulty}
                    </span>
                    <span className="puzzle-label">{puzzle.label}</span>
                    <Puzzle size={13} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card card-pad">
          <h2>Recent battles</h2>
          {battles.length === 0 ? (
            <p className="usage-help">Nothing played yet.</p>
          ) : (
            <ul className="battle-list">
              {battles.slice(0, 8).map((battle) => (
                <li key={battle.id}>
                  <Link href={`/arena/${battle.id}`}>
                    <span className={`battle-status ${battle.status}`}>
                      {battle.status}
                    </span>
                    <span className="battle-label">{battle.opponentLabel}</span>
                    <i>
                      {battle.aiLevel} · T{battle.turn}
                    </i>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
