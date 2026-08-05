import { CompetitiveSet, PokemonProfile } from "@/types/domain";
import { CompetitiveSnapshot } from "@/lib/competitive/models";
import { itemName, moveName as displayMove } from "@/lib/pokemon/names";
import { spreadLabel } from "@/lib/pokemon/stats";
import {
  DamageArena,
  DamageEntity,
  DamageOutcome,
  damageEntity,
  sideCapacity,
} from "./oracle";

/**
 * Turns raw damage rolls into the sentences a player actually memorises:
 * "Survives Flutter Mane Moonblast", "Kowtow Cleave KOs Basculegion". Every
 * benchmark names the exact set it was calculated against, because a survival
 * claim against an unstated spread is worthless.
 *
 * Server-only, because it runs on the simulator (see `oracle.ts`).
 */

export type Threat = {
  speciesId: string;
  profile: PokemonProfile;
  set: CompetitiveSet;
  /** 1-based meta rank, so the UI can say "vs #3". */
  rank: number;
  usage: number;
};

export type BenchmarkSide = { profile: PokemonProfile; set: CompetitiveSet };

export type Benchmark = {
  kind: "survival" | "offense";
  threatId: string;
  threatName: string;
  threatRank: number;
  moveName: string;
  /** The headline sentence. */
  text: string;
  /** The spread this was calculated against, always stated. */
  against: string;
  outcome: DamageOutcome;
  severity: "safe" | "risky" | "lethal";
};

const setLabel = (set: CompetitiveSet) =>
  `${spreadLabel(set.nature, set.evs)} · ${itemName(set.item)}`;

/**
 * The top meta Pokémon paired with their most-used set. `meta_threats` is already
 * ranked at import time, so this preserves that order.
 */
export function threatsFromSnapshot(
  snapshot: CompetitiveSnapshot,
  limit = 6,
): Threat[] {
  const profileById = new Map(
    snapshot.profiles.map((profile) => [profile.speciesId, profile]),
  );
  const threats: Threat[] = [];
  for (const record of snapshot.metaThreats) {
    if (threats.length >= limit) break;
    const profile = profileById.get(record.speciesId);
    if (!profile) continue;
    const set = snapshot.sets.find(
      (entry) =>
        entry.speciesId === record.speciesId ||
        entry.id.startsWith(`${record.speciesId}-`),
    );
    if (!set) continue;
    threats.push({
      speciesId: record.speciesId,
      profile,
      set,
      rank: threats.length + 1,
      usage: record.usage,
    });
  }
  return threats;
}

function severityOf(outcome: DamageOutcome): Benchmark["severity"] {
  if (!outcome.survivesOne) return "lethal";
  if (outcome.maxPercent >= 50) return "risky";
  return "safe";
}

/** The hardest hit one Pokémon's set can land on another, across its four moves. */
function hardestHit(
  arena: DamageArena,
  attackerIndex: number,
  defenderIndex: number,
  moves: readonly string[],
): { moveName: string; outcome: DamageOutcome } | undefined {
  let best: { moveName: string; outcome: DamageOutcome } | undefined;
  for (const move of moves) {
    const outcome = arena.damage(attackerIndex, defenderIndex, move);
    if (!outcome) continue;
    if (!best || outcome.maxPercent > best.outcome.maxPercent)
      best = { moveName: move, outcome };
  }
  return best;
}

export type SetBenchmarks = {
  survival: Benchmark[];
  offense: Benchmark[];
  /** Stated on every surface that renders these numbers. */
  caveat: string;
};

export const BENCHMARK_CAVEAT =
  "Calculated by the Pokémon Champions simulator in doubles at +0, against each threat's most-used spread, with neither side Terastallized.";

const chunk = <T>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size)
    out.push(items.slice(i, i + size));
  return out;
};

/**
 * Both halves of a set's identity against the current meta.
 *
 * Two scratch battles are built per batch of threats — one per attack direction —
 * because constructing a battle costs orders of magnitude more than reading a
 * damage roll out of one. Batching exists because a scratch battle can only hold
 * the format's picked team size per side (bring four in Reg M-B), so six threats
 * become two batches rather than one oversized side that would silently fail
 * team preview.
 */
export function benchmarksForSet(
  formatId: string,
  slot: BenchmarkSide,
  threats: Threat[],
  limit = 4,
): SetBenchmarks {
  const opposing = threats.filter(
    (threat) => threat.speciesId !== slot.profile.speciesId,
  );
  if (!opposing.length)
    return { survival: [], offense: [], caveat: BENCHMARK_CAVEAT };

  const mine = damageEntity(slot.profile, slot.set);
  const survival: Benchmark[] = [];
  const offense: Benchmark[] = [];

  for (const batch of chunk(opposing, sideCapacity(formatId).max)) {
    const theirs: DamageEntity[] = batch.map((threat) =>
      damageEntity(threat.profile, threat.set),
    );
    let outgoingArena: DamageArena;
    let incomingArena: DamageArena;
    try {
      outgoingArena = new DamageArena(formatId, [mine], theirs);
      incomingArena = new DamageArena(formatId, theirs, [mine]);
    } catch {
      // A malformed set should cost this batch's benchmarks, not the page.
      continue;
    }
    try {
      for (const [index, threat] of batch.entries()) {
        const incoming = hardestHit(incomingArena, index, 0, threat.set.moves);
        if (incoming) {
          const move = displayMove(incoming.moveName);
          const range = `${incoming.outcome.minPercent}–${incoming.outcome.maxPercent}%`;
          survival.push({
            kind: "survival",
            threatId: threat.speciesId,
            threatName: threat.profile.displayName,
            threatRank: threat.rank,
            moveName: move,
            text: incoming.outcome.survivesOne
              ? `Survives ${threat.profile.displayName} ${move} (${range})`
              : `Falls to ${threat.profile.displayName} ${move} (${range})`,
            against: setLabel(threat.set),
            outcome: incoming.outcome,
            severity: severityOf(incoming.outcome),
          });
        }

        const outgoing = hardestHit(outgoingArena, 0, index, slot.set.moves);
        if (!outgoing) continue;
        const move = displayMove(outgoing.moveName);
        const range = `${outgoing.outcome.minPercent}–${outgoing.outcome.maxPercent}%`;
        const kos = !outgoing.outcome.survivesOne;
        offense.push({
          kind: "offense",
          threatId: threat.speciesId,
          threatName: threat.profile.displayName,
          threatRank: threat.rank,
          moveName: move,
          text: kos
            ? `${move} KOs ${threat.profile.displayName} (${range})`
            : `${move} vs ${threat.profile.displayName}: ${outgoing.outcome.koText} (${range})`,
          against: setLabel(threat.set),
          outcome: outgoing.outcome,
          severity: kos
            ? "lethal"
            : outgoing.outcome.maxPercent >= 50
              ? "risky"
              : "safe",
        });
      }
    } finally {
      outgoingArena.dispose();
      incomingArena.dispose();
    }
  }

  return {
    // Worst incoming hit first: that is the number that decides whether a set works.
    survival: survival
      .sort((a, b) => b.outcome.maxPercent - a.outcome.maxPercent)
      .slice(0, limit),
    offense: offense
      .sort((a, b) => b.outcome.maxPercent - a.outcome.maxPercent)
      .slice(0, limit),
    caveat: BENCHMARK_CAVEAT,
  };
}
