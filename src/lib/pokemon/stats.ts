import { Dex } from "@pkmn/dex";
import { StatSpread } from "@/types/domain";

/**
 * Stat math for the formats this app supports.
 *
 * **Pokémon Champions does not use the mainline stat formula.** The installed
 * `pokemon-showdown` Champions mod replaces `statModify` entirely
 * (`data/mods/champions/scripts.js`): there is no IV term, no level term, and
 * EVs are added directly rather than divided by four.
 *
 *     HP    = base + ev + 75
 *     other = base + ev + 20, then x1.1 / x0.9 for the nature
 *
 * That is why observed Champions spreads look like `Timid:2/0/0/32/0/32` and sum
 * to ~66 instead of 508 — the cap is 32 per stat, not 252. Applying the mainline
 * formula to this data produces numbers that are wrong by 20-40%, so the
 * distinction is load-bearing for both the speed-tier explorer and every damage
 * benchmark.
 *
 * The mainline formula is kept because the roadmap's Phase 4 adds historical
 * games, and because it is the only way to explain the difference to a player.
 *
 * These values are verified against the simulator in `tests/stats.test.ts`.
 */

export const VGC_LEVEL = 50;

export type StatKey = keyof StatSpread;

export const STAT_KEYS: readonly StatKey[] = [
  "hp",
  "atk",
  "def",
  "spa",
  "spd",
  "spe",
] as const;

/** Which stat system a format uses. Derived from the format, never hand-set per Pokémon. */
export type StatSystem = "champions" | "mainline";

/** The per-stat EV ceiling, which differs sharply between the two systems. */
export const EV_CAP: Record<StatSystem, number> = {
  champions: 32,
  mainline: 252,
};

/** The total EV budget across all six stats. */
export const EV_BUDGET: Record<StatSystem, number> = {
  champions: 66,
  mainline: 508,
};

const gen9 = Dex.forGen(9);

/** Showdown's boost table, used for both directions of a stat stage. */
const BOOST_TABLE = [1, 1.5, 2, 2.5, 3, 3.5, 4] as const;

/** Showdown's `trunc`: truncate toward zero, optionally through a bit width. */
function trunc(value: number, bits = 0): number {
  if (bits) return (value >>> 0) % 2 ** bits;
  return Math.trunc(value);
}

/**
 * Showdown's `Battle#modify`: a 4096-denominator chained modifier with
 * "poke-rounding". Keeping this identical to the sim is what makes displayed
 * speeds trustworthy.
 */
export function modify(
  value: number,
  numerator: number,
  denominator = 1,
): number {
  const tr = Math.trunc;
  const modifier = tr((numerator * 4096) / denominator);
  return tr((tr(value * modifier) + 2048 - 1) / 4096);
}

/** +1 is x1.5, -1 is /1.5, clamped to the +/-6 the engine allows. */
export function stageMultiply(stat: number, stage: number): number {
  const clamped = Math.max(-6, Math.min(6, Math.trunc(stage)));
  if (clamped === 0) return stat;
  return clamped > 0
    ? Math.floor(stat * BOOST_TABLE[clamped])
    : Math.floor(stat / BOOST_TABLE[-clamped]);
}

export type NatureEffect = { plus?: StatKey; minus?: StatKey };

/** Neutral natures (Serious, Hardy, ...) carry no plus/minus at all. */
export function natureEffect(nature: string | undefined): NatureEffect {
  if (!nature) return {};
  const entry = gen9.natures.get(nature);
  if (!entry?.exists) return {};
  return {
    plus: entry.plus as StatKey | undefined,
    minus: entry.minus as StatKey | undefined,
  };
}

/**
 * The nature multiplier, applied exactly as the Champions mod does: a 16-bit
 * truncating multiply rather than a float multiply, so results match the sim
 * bit-for-bit.
 */
function applyNature(stat: number, nature: NatureEffect, key: StatKey): number {
  if (key === "hp") return stat;
  if (nature.plus === key) return trunc(trunc(stat * 110, 16) / 100);
  if (nature.minus === key) return trunc(trunc(stat * 90, 16) / 100);
  return stat;
}

export type ComputeStatsInput = {
  nature?: string;
  evs?: Partial<StatSpread>;
  /** Ignored under the Champions system, which has no IV term. */
  ivs?: Partial<StatSpread>;
  /** Ignored under the Champions system, which has no level term. */
  level?: number;
  system?: StatSystem;
};

/** Final stats, before any in-battle stage, item, or ability modifier. */
export function computeStats(
  baseStats: StatSpread,
  {
    nature,
    evs,
    ivs,
    level = VGC_LEVEL,
    system = "champions",
  }: ComputeStatsInput = {},
): StatSpread {
  const effect = natureEffect(nature);
  const result = {} as StatSpread;
  for (const key of STAT_KEYS) {
    const ev = evs?.[key] ?? 0;
    const base = baseStats[key];
    if (system === "champions") {
      // No IVs, no level: the whole formula is base + ev + a flat constant.
      const raw = key === "hp" ? base + ev + 75 : base + ev + 20;
      result[key] = applyNature(raw, effect, key);
      continue;
    }
    const iv = ivs?.[key] ?? 31;
    if (key === "hp") {
      result.hp =
        base === 1
          ? 1 // Shedinja
          : Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100) +
            level +
            10;
      continue;
    }
    const raw =
      Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100) + 5;
    const modifier = effect.plus === key ? 1.1 : effect.minus === key ? 0.9 : 1;
    result[key] = Math.floor(raw * modifier);
  }
  return result;
}

/**
 * Everything that can change a Pokémon's speed in a VGC game, expressed so the
 * speed-tier explorer's toggles map one-to-one onto fields.
 */
export type SpeedModifiers = {
  /** Net stat stages, so Icy Wind is -1 and a Dragon Dance is +1. */
  stage?: number;
  tailwind?: boolean;
  choiceScarf?: boolean;
  /** Protosynthesis / Quark Drive / Booster Energy raising Speed. */
  boosterSpeed?: boolean;
  /** Chlorophyll, Swift Swim, Sand Rush, Slush Rush. */
  weatherDoubled?: boolean;
  unburden?: boolean;
  quickFeet?: boolean;
  slowStart?: boolean;
  paralysis?: boolean;
  ironBall?: boolean;
};

/**
 * Applies stages first, then the ability/item chain, then paralysis — the same
 * order `Pokemon#getStat` uses. Trick Room is deliberately absent: it reverses
 * turn *order* without changing the number, so it belongs in `speedOrder`.
 */
export function effectiveSpeed(
  speed: number,
  mods: SpeedModifiers = {},
): number {
  let value = stageMultiply(speed, mods.stage ?? 0);
  if (mods.weatherDoubled) value = modify(value, 2);
  if (mods.unburden) value = modify(value, 2);
  if (mods.quickFeet) value = modify(value, 3, 2);
  if (mods.boosterSpeed) value = modify(value, 3, 2);
  if (mods.slowStart) value = modify(value, 1, 2);
  if (mods.choiceScarf) value = modify(value, 3, 2);
  if (mods.ironBall) value = modify(value, 1, 2);
  if (mods.tailwind) value = modify(value, 2);
  if (mods.paralysis) value = modify(value, 1, 2);
  return Math.min(value, 10000);
}

/**
 * Sorts fastest-first, or slowest-first under Trick Room. Ties keep the caller's
 * order, which the arena relies on to show a stable speed strip.
 */
export function speedOrder<T>(
  entries: readonly T[],
  speedOf: (entry: T) => number,
  options: { trickRoom?: boolean } = {},
): T[] {
  const sign = options.trickRoom ? -1 : 1;
  return entries
    .map((entry, index) => ({ entry, index, speed: speedOf(entry) }))
    .sort((a, b) => sign * (b.speed - a.speed) || a.index - b.index)
    .map((row) => row.entry);
}

const STAT_LABELS: Record<StatKey, string> = {
  hp: "HP",
  atk: "Atk",
  def: "Def",
  spa: "SpA",
  spd: "SpD",
  spe: "Spe",
};

export const statLabel = (key: StatKey) => STAT_LABELS[key];

/**
 * "Timid 32 SpA / 32 Spe" — the shorthand players use, so a speed-tier row can
 * show which spread produced its number.
 */
export function spreadLabel(
  nature: string | undefined,
  evs: Partial<StatSpread> | undefined,
): string {
  const invested = STAT_KEYS.filter((key) => (evs?.[key] ?? 0) > 0).map(
    (key) => `${evs?.[key]} ${STAT_LABELS[key]}`,
  );
  const spread = invested.length ? invested.join(" / ") : "no EVs";
  return nature ? `${nature} ${spread}` : spread;
}
