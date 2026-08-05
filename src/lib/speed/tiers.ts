import { CompetitiveSnapshot, OptionUsage } from "@/lib/competitive/models";
import { parseSpread } from "@/lib/competitive/spreads";
import { itemName } from "@/lib/pokemon/names";
import {
  SpeedModifiers,
  computeStats,
  effectiveSpeed,
  spreadLabel,
} from "@/lib/pokemon/stats";
import { PokemonType, StatSpread } from "@/types/domain";

/**
 * The speed-tier table: every legal Pokémon at its most-used spread, sorted by
 * final Speed, with the modifiers that decide real games layered on top.
 *
 * Framework-agnostic and free of `pokemon-showdown` so the page can recompute
 * instantly as toggles change, rather than round-tripping to the server for
 * every Tailwind flick.
 *
 * Each row states the spread it came from. That matters: these are the *most
 * used* spreads from ladder evidence, not a claim that every Kingambit runs 32
 * Speed.
 */

export type SpeedTierEntry = {
  speciesId: string;
  displayName: string;
  types: [PokemonType, PokemonType?];
  spriteUrl?: string;
  /** Usage share in the dataset, for weighting attention. */
  usage: number;
  baseSpeed: number;
  /** Final Speed at the observed spread, before field modifiers. */
  speed: number;
  /** Speed after the caller's modifiers, which is what the table sorts on. */
  modifiedSpeed: number;
  nature?: string;
  evs: Partial<StatSpread>;
  /** "Timid 32 SpA / 32 Spe" — always shown so the number is falsifiable. */
  spreadLabel: string;
  /** How much of the usage runs this exact spread. */
  spreadShare: number;
  /** Most-used item, which decides whether Choice Scarf is plausible. */
  item?: string;
  itemShare: number;
  /** True when this row is one of the viewer's own team members. */
  mine?: boolean;
};

export type SpeedToggles = {
  tailwind?: boolean;
  trickRoom?: boolean;
  /** Icy Wind / Electroweb stages applied to this row, as a negative number. */
  stage?: number;
  choiceScarf?: boolean;
  paralysis?: boolean;
  boosterSpeed?: boolean;
};

const share = (options: OptionUsage[] | undefined, name: string | undefined) =>
  options?.find((option) => option.name === name)?.usage ?? 0;

/**
 * Builds the unmodified table once. Toggles are applied separately by
 * `applyToggles` so the expensive part is not redone on every checkbox.
 */
export function buildSpeedTiers(
  snapshot: CompetitiveSnapshot,
  options: { minUsage?: number } = {},
): SpeedTierEntry[] {
  const minUsage = options.minUsage ?? 0;
  const speciesById = new Map(
    snapshot.species.map((entry) => [entry.speciesId, entry]),
  );
  const rows: SpeedTierEntry[] = [];
  for (const profile of snapshot.profiles) {
    const competitive = speciesById.get(profile.speciesId);
    const usage = competitive?.usage.usage ?? 0;
    if (usage < minUsage) continue;
    const topSpread = competitive?.spreads[0];
    const parsed = parseSpread(topSpread?.name);
    const evs = parsed?.evs ?? {};
    const nature = parsed?.nature ?? competitive?.natures[0]?.name;
    const stats = computeStats(profile.baseStats, { nature, evs });
    const item = competitive?.items[0]?.name;
    rows.push({
      speciesId: profile.speciesId,
      displayName: profile.displayName,
      types: profile.types,
      spriteUrl: profile.spriteUrl,
      usage,
      baseSpeed: profile.baseStats.spe,
      speed: stats.spe,
      modifiedSpeed: stats.spe,
      nature,
      evs,
      spreadLabel: spreadLabel(nature, evs),
      spreadShare: topSpread?.usage ?? 0,
      item: item ? itemName(item) : undefined,
      itemShare: share(competitive?.items, item),
    });
  }
  return rows.sort(
    (a, b) => b.speed - a.speed || a.displayName.localeCompare(b.displayName),
  );
}

/**
 * Applies field modifiers and re-sorts. Trick Room inverts the ordering without
 * changing any number, which is exactly how the game treats it.
 */
export function applyToggles(
  rows: SpeedTierEntry[],
  toggles: SpeedToggles,
): SpeedTierEntry[] {
  const mods: SpeedModifiers = {
    tailwind: toggles.tailwind,
    stage: toggles.stage,
    choiceScarf: toggles.choiceScarf,
    paralysis: toggles.paralysis,
    boosterSpeed: toggles.boosterSpeed,
  };
  const sign = toggles.trickRoom ? -1 : 1;
  return rows
    .map((row) => ({ ...row, modifiedSpeed: effectiveSpeed(row.speed, mods) }))
    .sort(
      (a, b) =>
        sign * (b.modifiedSpeed - a.modifiedSpeed) ||
        a.displayName.localeCompare(b.displayName),
    );
}

export type SpeedComparison = {
  /** Rows this Pokémon outspeeds, at the given modifiers. */
  faster: number;
  slower: number;
  ties: number;
  /** 0-1: the share of the table this outspeeds. Higher is faster. */
  percentile: number;
};

/**
 * "Do I outspeed the field?" expressed as a single number, which is the question
 * a speed tier actually exists to answer.
 */
export function compareSpeed(
  speed: number,
  rows: SpeedTierEntry[],
  toggles: { trickRoom?: boolean } = {},
): SpeedComparison {
  let faster = 0;
  let slower = 0;
  let ties = 0;
  for (const row of rows) {
    if (row.modifiedSpeed === speed) ties += 1;
    else if (row.modifiedSpeed > speed) faster += 1;
    else slower += 1;
  }
  const total = rows.length || 1;
  // Under Trick Room, being slower is being "first", so the percentile flips.
  const winning = toggles.trickRoom ? faster : slower;
  return { faster, slower, ties, percentile: winning / total };
}

/**
 * The Pokémon immediately above and below a given Speed — the practical
 * "who am I racing" answer for EV tuning.
 */
export function neighbours(
  speed: number,
  rows: SpeedTierEntry[],
  window = 3,
): { above: SpeedTierEntry[]; below: SpeedTierEntry[] } {
  const above: SpeedTierEntry[] = [];
  const below: SpeedTierEntry[] = [];
  for (const row of rows) {
    if (row.modifiedSpeed > speed) above.push(row);
    else if (row.modifiedSpeed < speed) below.push(row);
  }
  return {
    above: above.slice(-window),
    below: below.slice(0, window),
  };
}
