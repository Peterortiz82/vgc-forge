import { CompetitiveSnapshot } from "@/lib/competitive/models";
import { generateVgcTeam } from "@/lib/recommendations/vgc-generator";
import { CompetitiveSet, Preferences } from "@/types/domain";
import type { BattleMember } from "./types";

/**
 * Where an arena opponent comes from.
 *
 * The default is a *derived meta team*: the existing generator, in
 * tournament-proven mode, anchored on a given meta-threat rank. That reuses the
 * whole scoring pipeline, comes pre-validated by the Showdown team validator, and
 * is reproducible from `(datasetId, rank)` alone — so a battle replay does not
 * need to store how the opponent was invented, only what it was.
 *
 * It is labelled honestly. Invariant 2 exists because Smogon chaos publishes
 * marginal usage rather than correlated teams, so this is "a plausible team built
 * from what the ladder runs", never "a team someone actually brought".
 */

export type OpponentSource = "meta-rank" | "saved-team" | "random-battle";

export type ArenaOpponent = {
  source: OpponentSource;
  label: string;
  /** Shown next to the label so the provenance travels with the battle. */
  provenance: string;
  members: BattleMember[];
};

const NEUTRAL: Preferences = {
  playstyle: "No preference",
  speedMode: "Automatic",
  risk: "Consistent",
};

/** The meta ranks worth practising against, with their display names. */
export function opponentChoices(
  snapshot: CompetitiveSnapshot,
  limit = 10,
): { rank: number; speciesId: string; displayName: string; usage: number }[] {
  const profileById = new Map(
    snapshot.profiles.map((profile) => [profile.speciesId, profile]),
  );
  return snapshot.metaThreats.slice(0, limit).flatMap((threat, index) => {
    const profile = profileById.get(threat.speciesId);
    if (!profile) return [];
    return [
      {
        rank: index + 1,
        speciesId: threat.speciesId,
        displayName: profile.displayName,
        usage: threat.usage,
      },
    ];
  });
}

/**
 * Builds the opponent for a given meta rank.
 *
 * Returns undefined rather than throwing when the rank has no generatable team,
 * so the caller can fall back to another rank instead of failing the request.
 */
export function metaOpponent(
  snapshot: CompetitiveSnapshot,
  rank: number,
): ArenaOpponent | undefined {
  const choices = opponentChoices(snapshot, Math.max(rank, 1));
  const target = choices.find((choice) => choice.rank === rank) ?? choices[0];
  if (!target) return undefined;
  try {
    const result = generateVgcTeam(
      {
        pokemon: target.speciesId,
        format: snapshot.datasets[0]?.format.id ?? "",
        mode: "tournament-proven",
        preferences: NEUTRAL,
      },
      snapshot,
    );
    const profileById = new Map(
      snapshot.profiles.map((profile) => [profile.speciesId, profile]),
    );
    const members = result.team.flatMap((member): BattleMember[] => {
      const profile = profileById.get(member.speciesId);
      if (!profile) return [];
      return [
        {
          speciesId: member.speciesId,
          displayName: profile.displayName,
          set: member.set as CompetitiveSet,
        },
      ];
    });
    if (members.length < 4) return undefined;
    return {
      source: "meta-rank",
      label: `#${target.rank} ${target.displayName} core`,
      provenance: `Derived meta team anchored on the #${target.rank} most threatening Pokémon (${(target.usage * 100).toFixed(1)}% usage). Assembled from marginal usage by the same generator that builds your teams — not a team list anyone actually brought.`,
      members,
    };
  } catch {
    return undefined;
  }
}

/** Wraps one of the player's own saved teams as an opponent, for mirror practice. */
export function savedTeamOpponent(
  label: string,
  members: BattleMember[],
): ArenaOpponent | undefined {
  if (members.length < 4) return undefined;
  return {
    source: "saved-team",
    label,
    provenance:
      "One of your own saved teams, so you know exactly what it can do. Useful for testing a line rather than being surprised.",
    members,
  };
}
