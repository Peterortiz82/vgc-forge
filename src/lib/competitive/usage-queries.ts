import { and, desc, eq, gte, ilike, sql } from "drizzle-orm";
import { database } from "@/db/client";
import {
  competitiveDatasets,
  formatPokemon,
  metaThreats,
  optionUsage,
  pokemon as pokemonTable,
  pokemonUsage,
  teammateStats,
} from "@/db/schema";
import { PokemonType, StatSpread } from "@/types/domain";
import { parseSpread } from "./spreads";

/**
 * Targeted reads for the usage explorer.
 *
 * Deliberately *not* built on `loadDatabaseSnapshot()`. That loader pulls a whole
 * dataset into memory and filters at `usage >= 0.005` / `conditionalUsage >=
 * 0.01`, which is right for team generation and wrong for an explorer: the
 * long tail is exactly what someone browsing wants to see, and truncating it
 * silently would misrepresent the data.
 */

export type UsageLeader = {
  speciesId: string;
  displayName: string;
  dexNumber: number;
  types: [PokemonType, PokemonType?];
  baseStats: StatSpread;
  usage: number;
  rawCount: number;
  rank: number;
  /** Meta-threat rank when this species is in the imported top 50. */
  threatRank?: number;
};

export type UsageOption = {
  name: string;
  usage: number;
  count?: number;
};

export type UsageSpread = UsageOption & {
  nature: string;
  evs: StatSpread;
};

export type TeammateEntry = {
  speciesId: string;
  displayName: string;
  /** Share of this Pokémon's teams that also ran the teammate. */
  conditionalUsage: number;
  /** How much more often they appear together than chance would predict. */
  lift: number;
  count: number;
};

export type SpeciesUsageDetail = {
  species: UsageLeader;
  abilities: UsageOption[];
  items: UsageOption[];
  moves: UsageOption[];
  teraTypes: UsageOption[];
  natures: UsageOption[];
  spreads: UsageSpread[];
  /** Smogon's "Checks and Counters" — imported since day one, never displayed. */
  checksAndCounters: UsageOption[];
  teammates: TeammateEntry[];
  /** Pokémon that run *this* one as a teammate, which the forward table misses. */
  partneredBy: TeammateEntry[];
};

export type DatasetInfo = {
  id: string;
  formatId: string;
  month: string;
  ratingCutoff: number;
  sampleSize: number;
  sourceUrl: string | null;
};

/** The newest ready dataset for a format, without building a whole snapshot. */
export async function currentDataset(
  formatId: string,
): Promise<DatasetInfo | undefined> {
  if (!process.env.DATABASE_URL) return undefined;
  const [row] = await database()
    .select({
      id: competitiveDatasets.id,
      formatId: competitiveDatasets.formatId,
      month: competitiveDatasets.month,
      ratingCutoff: competitiveDatasets.ratingCutoff,
      sampleSize: competitiveDatasets.sampleSize,
      sourceUrl: competitiveDatasets.sourceUrl,
    })
    .from(competitiveDatasets)
    .where(
      and(
        eq(competitiveDatasets.formatId, formatId),
        eq(competitiveDatasets.status, "ready"),
      ),
    )
    .orderBy(
      desc(competitiveDatasets.month),
      desc(competitiveDatasets.ratingCutoff),
      desc(competitiveDatasets.sampleSize),
    )
    .limit(1);
  return row;
}

/**
 * The usage leaderboard, ranked. `rank` is computed over the whole dataset rather
 * than the returned page, so page two starts at 51 rather than 1.
 */
export async function listUsageLeaders(
  dataset: DatasetInfo,
  options: { limit?: number; offset?: number; search?: string } = {},
): Promise<UsageLeader[]> {
  const limit = Math.min(options.limit ?? 60, 400);
  const search = options.search?.trim();
  const rows = await database()
    .select({
      speciesId: pokemonUsage.pokemonId,
      displayName: pokemonTable.displayName,
      dexNumber: pokemonTable.nationalDex,
      types: pokemonTable.types,
      baseStats: pokemonTable.baseStats,
      usage: pokemonUsage.usage,
      rawCount: pokemonUsage.rawCount,
      threatRank: metaThreats.rank,
      rank: sql<number>`rank() over (order by ${pokemonUsage.usage} desc)`,
    })
    .from(pokemonUsage)
    .innerJoin(pokemonTable, eq(pokemonUsage.pokemonId, pokemonTable.id))
    .leftJoin(
      metaThreats,
      and(
        eq(metaThreats.datasetId, pokemonUsage.datasetId),
        eq(metaThreats.pokemonId, pokemonUsage.pokemonId),
      ),
    )
    .where(
      search
        ? and(
            eq(pokemonUsage.datasetId, dataset.id),
            ilike(pokemonTable.displayName, `%${search}%`),
          )
        : eq(pokemonUsage.datasetId, dataset.id),
    )
    .orderBy(desc(pokemonUsage.usage))
    .limit(limit)
    .offset(options.offset ?? 0);
  return rows.map((row) => ({
    speciesId: row.speciesId,
    displayName: row.displayName,
    dexNumber: row.dexNumber,
    types: row.types as [PokemonType, PokemonType?],
    baseStats: row.baseStats as StatSpread,
    usage: row.usage,
    rawCount: row.rawCount,
    rank: Number(row.rank),
    threatRank: row.threatRank ?? undefined,
  }));
}

const toOption = (row: {
  option: string;
  usage: number;
  count: number | null;
}): UsageOption => ({
  name: row.option,
  usage: row.usage,
  count: row.count ?? undefined,
});

/**
 * Everything known about one Pokémon in one dataset. Unfiltered on purpose — a
 * 0.2% item is exactly the kind of detail an explorer exists to surface.
 */
export async function getSpeciesUsageDetail(
  dataset: DatasetInfo,
  speciesId: string,
): Promise<SpeciesUsageDetail | undefined> {
  const db = database();
  const [speciesRow, optionRows, teammateRows, reverseRows] = await Promise.all(
    [
      db
        .select({
          speciesId: pokemonUsage.pokemonId,
          displayName: pokemonTable.displayName,
          dexNumber: pokemonTable.nationalDex,
          types: pokemonTable.types,
          baseStats: pokemonTable.baseStats,
          usage: pokemonUsage.usage,
          rawCount: pokemonUsage.rawCount,
          threatRank: metaThreats.rank,
        })
        .from(pokemonUsage)
        .innerJoin(pokemonTable, eq(pokemonUsage.pokemonId, pokemonTable.id))
        .leftJoin(
          metaThreats,
          and(
            eq(metaThreats.datasetId, pokemonUsage.datasetId),
            eq(metaThreats.pokemonId, pokemonUsage.pokemonId),
          ),
        )
        .where(
          and(
            eq(pokemonUsage.datasetId, dataset.id),
            eq(pokemonUsage.pokemonId, speciesId),
          ),
        )
        .limit(1),
      db
        .select({
          type: optionUsage.type,
          option: optionUsage.option,
          usage: optionUsage.usage,
          count: optionUsage.count,
        })
        .from(optionUsage)
        .where(
          and(
            eq(optionUsage.datasetId, dataset.id),
            eq(optionUsage.pokemonId, speciesId),
          ),
        )
        .orderBy(desc(optionUsage.usage)),
      db
        .select({
          speciesId: teammateStats.teammateId,
          displayName: pokemonTable.displayName,
          conditionalUsage: teammateStats.conditionalUsage,
          lift: teammateStats.lift,
          count: teammateStats.count,
        })
        .from(teammateStats)
        .innerJoin(pokemonTable, eq(teammateStats.teammateId, pokemonTable.id))
        .where(
          and(
            eq(teammateStats.datasetId, dataset.id),
            eq(teammateStats.pokemonId, speciesId),
          ),
        )
        .orderBy(desc(teammateStats.lift))
        .limit(20),
      // Uses the teammate_reverse_idx added for exactly this direction.
      db
        .select({
          speciesId: teammateStats.pokemonId,
          displayName: pokemonTable.displayName,
          conditionalUsage: teammateStats.conditionalUsage,
          lift: teammateStats.lift,
          count: teammateStats.count,
        })
        .from(teammateStats)
        .innerJoin(pokemonTable, eq(teammateStats.pokemonId, pokemonTable.id))
        .where(
          and(
            eq(teammateStats.datasetId, dataset.id),
            eq(teammateStats.teammateId, speciesId),
          ),
        )
        .orderBy(desc(teammateStats.lift))
        .limit(20),
    ],
  );

  const row = speciesRow[0];
  if (!row) return undefined;

  const byType = (type: string) =>
    optionRows.filter((entry) => entry.type === type).map(toOption);
  const spreads: UsageSpread[] = optionRows
    .filter((entry) => entry.type === "spread")
    .flatMap((entry) => {
      const parsed = parseSpread(entry.option);
      if (!parsed) return [];
      return [
        {
          name: entry.option,
          usage: entry.usage,
          count: entry.count ?? undefined,
          nature: parsed.nature,
          evs: parsed.evs,
        },
      ];
    });

  return {
    species: {
      speciesId: row.speciesId,
      displayName: row.displayName,
      dexNumber: row.dexNumber,
      types: row.types as [PokemonType, PokemonType?],
      baseStats: row.baseStats as StatSpread,
      usage: row.usage,
      rawCount: row.rawCount,
      rank: 0,
      threatRank: row.threatRank ?? undefined,
    },
    abilities: byType("ability"),
    items: byType("item"),
    moves: byType("move"),
    teraTypes: byType("tera"),
    natures: byType("nature"),
    spreads,
    checksAndCounters: byType("counter"),
    teammates: teammateRows,
    partneredBy: reverseRows,
  };
}

/**
 * "Who runs Assault Vest?" — the reverse of the per-Pokémon view, enabled by the
 * `option_usage_option_idx` index. Answers a question the builder cannot.
 */
export async function whoRuns(
  dataset: DatasetInfo,
  type: "move" | "item" | "ability" | "nature" | "tera",
  option: string,
  limit = 25,
): Promise<{ speciesId: string; displayName: string; usage: number }[]> {
  return database()
    .select({
      speciesId: optionUsage.pokemonId,
      displayName: pokemonTable.displayName,
      usage: optionUsage.usage,
    })
    .from(optionUsage)
    .innerJoin(pokemonTable, eq(optionUsage.pokemonId, pokemonTable.id))
    .where(
      and(
        eq(optionUsage.datasetId, dataset.id),
        eq(optionUsage.type, type),
        eq(optionUsage.option, option),
        gte(optionUsage.usage, 0.01),
      ),
    )
    .orderBy(desc(optionUsage.usage))
    .limit(limit);
}

/** How many legal species the format has, for the explorer's header. */
export async function countLegalSpecies(formatId: string): Promise<number> {
  const [row] = await database()
    .select({ value: sql<number>`count(*)::int` })
    .from(formatPokemon)
    .where(
      and(eq(formatPokemon.formatId, formatId), eq(formatPokemon.legal, true)),
    );
  return row?.value ?? 0;
}
