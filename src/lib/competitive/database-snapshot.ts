import { and, count, desc, eq, gte } from "drizzle-orm";
import { TeamValidator } from "pokemon-showdown";
import { database } from "@/db/client";
import {
  competitiveDatasets,
  formatPokemon,
  formats as formatTable,
  metaThreats as metaThreatTable,
  optionUsage as optionUsageTable,
  pokemon as pokemonTable,
  pokemonUsage as pokemonUsageTable,
  teammateStats as teammateTable,
} from "@/db/schema";
import {
  CompetitiveSet,
  PokemonProfile,
  PokemonType,
  StatSpread,
  VgcFormat,
} from "@/types/domain";
import {
  CompetitiveSnapshot,
  OptionUsage,
  SpeciesCompetitiveData,
} from "./models";
import { inferRoles } from "./roles";
import { emptyEvs, parseSpread } from "./spreads";

/**
 * Snapshots are large (every legal species plus every option row above the
 * usage floor), so the cache is bounded. Dataset ids are stable and a new import
 * produces a new id, so evicting the least-recently-used entry only ever costs a
 * rebuild, never correctness.
 */
const SNAPSHOT_CACHE_LIMIT = 3;
const snapshotCache = new Map<string, CompetitiveSnapshot>();

function cacheSnapshot(datasetId: string, snapshot: CompetitiveSnapshot) {
  snapshotCache.delete(datasetId);
  snapshotCache.set(datasetId, snapshot);
  while (snapshotCache.size > SNAPSHOT_CACHE_LIMIT) {
    const oldest = snapshotCache.keys().next();
    if (oldest.done) break;
    snapshotCache.delete(oldest.value);
  }
}

function readCachedSnapshot(datasetId: string) {
  const cached = snapshotCache.get(datasetId);
  // Re-inserting marks it as most recently used.
  if (cached) cacheSnapshot(datasetId, cached);
  return cached;
}

function profileFromRow(row: {
  id: string;
  nationalDex: number;
  displayName: string;
  baseSpeciesId: string | null;
  formName: string | null;
  types: string[];
  baseStats: Record<string, number>;
  canonicalData: Record<string, unknown>;
  legalAbilities: string[];
  legalMoves: string[];
  restricted: boolean;
  mythical: boolean;
}): PokemonProfile {
  return {
    speciesId: row.id,
    displayName: row.displayName,
    dexNumber: row.nationalDex,
    baseSpeciesId: row.baseSpeciesId ?? undefined,
    types: row.types as [PokemonType, PokemonType?],
    baseStats: row.baseStats as StatSpread,
    roles: [],
    styleTags: ["Balance"],
    speedModes: ["Automatic"],
    setTemplateIds: [],
    commonPartnerIds: [],
    legalAbilities: row.legalAbilities,
    legalMoves: row.legalMoves,
    restricted: row.restricted,
    mythical: row.mythical,
    battleOnly: row.canonicalData.battleOnly as string | string[] | undefined,
    requiredItem:
      (row.canonicalData.requiredItem as string | undefined) ??
      (row.canonicalData.requiredItems as string[] | undefined)?.[0],
  };
}

function optionMap(
  rows: {
    pokemonId: string;
    type: string;
    option: string;
    usage: number;
    count: number | null;
  }[],
) {
  const map = new Map<string, Record<string, OptionUsage[]>>();
  for (const row of rows) {
    if (!row.option.trim()) continue;
    const types = map.get(row.pokemonId) ?? {};
    const values = types[row.type] ?? [];
    values.push({
      name: row.option,
      usage: row.usage,
      count: row.count ?? undefined,
    });
    types[row.type] = values;
    map.set(row.pokemonId, types);
  }
  return map;
}

function fallbackMoves(
  profile: PokemonProfile,
  validator: ReturnType<typeof TeamValidator.get>,
) {
  return (profile.legalMoves ?? [])
    .map((id) => validator.dex.moves.get(id))
    .filter((move) => move.exists && move.category !== "Status")
    .sort((a, b) => {
      const aStab = profile.types.includes(a.type as PokemonType) ? 1 : 0;
      const bStab = profile.types.includes(b.type as PokemonType) ? 1 : 0;
      return (
        bStab - aStab ||
        b.basePower - a.basePower ||
        a.name.localeCompare(b.name)
      );
    })
    .map((move) => move.name);
}

function coherentSets(
  profile: PokemonProfile,
  options: Record<string, OptionUsage[]>,
  usageCount: number,
  formatId: string,
  validator: ReturnType<typeof TeamValidator.get>,
): CompetitiveSet[] {
  const observedMoves = options.move ?? [];
  const observedAbilities = options.ability ?? [];
  const roles = inferRoles(profile, observedMoves, observedAbilities);
  profile.roles = roles.length ? roles : inferRoles(profile, [], []);
  profile.styleTags =
    profile.baseStats.spe >= 100 ? ["Hyper offense", "Balance"] : ["Balance"];
  profile.speedModes =
    profile.baseStats.spe <= 60
      ? ["Trick Room", "Automatic"]
      : profile.baseStats.spe >= 100
        ? ["Fast", "Automatic"]
        : ["Automatic"];
  const spread = parseSpread(options.spread?.[0]?.name);
  const special = profile.baseStats.spa > profile.baseStats.atk;
  const trickRoom =
    profile.roles.includes("Trick Room attacker") &&
    observedMoves.some((move) => move.name === "Trick Room");
  const evs =
    spread?.evs ??
    (trickRoom
      ? { ...emptyEvs, hp: 252, [special ? "spa" : "atk"]: 252, spd: 4 }
      : { ...emptyEvs, hp: 4, [special ? "spa" : "atk"]: 252, spe: 252 });
  const nature =
    spread?.nature ??
    (trickRoom ? (special ? "Quiet" : "Brave") : special ? "Timid" : "Jolly");
  const items = [
    ...(profile.requiredItem ? [profile.requiredItem] : []),
    ...(options.item ?? []).slice(0, 4).map((item) => item.name),
    ...(usageCount ? [] : ["Focus Sash", "Sitrus Berry", "Leftovers"]),
  ].filter((item, index, all) => item && all.indexOf(item) === index);
  const baseSpecies = profile.battleOnly
    ? validator.dex.species.get(
        Array.isArray(profile.battleOnly)
          ? profile.battleOnly[0]
          : profile.battleOnly,
      )
    : validator.dex.species.get(profile.speciesId);
  const ability: string = profile.battleOnly
    ? String(Object.values(baseSpecies.abilities)[0] ?? "Unknown")
    : (options.ability?.[0]?.name ?? profile.legalAbilities?.[0] ?? "Unknown");
  if (profile.battleOnly && !profile.legalAbilities?.includes(ability))
    profile.legalAbilities = [...(profile.legalAbilities ?? []), ability];
  const fallbacks = fallbackMoves(profile, validator);
  const confidence: CompetitiveSet["confidence"] =
    usageCount >= 5000 ? "high" : usageCount >= 500 ? "medium" : "low";

  return items.slice(0, 4).flatMap((item, itemIndex) => {
    const itemData = validator.dex.items.get(item);
    const attacksOnly = itemData.isChoice || item === "Assault Vest";
    const moves = [
      ...observedMoves.map((move) => move.name),
      ...fallbacks,
      ...(!attacksOnly && profile.legalMoves?.includes("protect")
        ? ["Protect"]
        : []),
    ]
      .filter((move, index, all) => all.indexOf(move) === index)
      .filter(
        (move) =>
          !attacksOnly || validator.dex.moves.get(move).category !== "Status",
      )
      .slice(0, 4);
    if (moves.length !== 4) return [];
    const setRoles = inferRoles(
      profile,
      moves.map((name) => ({ name, usage: 1 })),
      [{ name: ability, usage: 1 }],
    );
    if (itemData.isChoice && !setRoles.includes("Choice-item attacker"))
      setRoles.push("Choice-item attacker");
    const setStyles = new Set<CompetitiveSet["styleTags"][number]>(["Balance"]);
    if (
      setRoles.includes("Weather setter") ||
      setRoles.includes("Weather abuser")
    )
      setStyles.add("Weather");
    if (
      setRoles.includes("Trick Room setter") ||
      setRoles.includes("Trick Room attacker")
    )
      setStyles.add("Trick Room");
    if (
      setRoles.includes("Fast attacker") ||
      setRoles.includes("Setup sweeper") ||
      setRoles.includes("Choice-item attacker")
    )
      setStyles.add("Hyper offense");
    if (
      setRoles.includes("Bulky attacker") ||
      setRoles.includes("Recovery support")
    )
      setStyles.add("Bulky offense");
    const setSpeedModes = new Set<CompetitiveSet["speedModes"][number]>([
      "Automatic",
    ]);
    if (
      setRoles.includes("Trick Room setter") ||
      setRoles.includes("Trick Room attacker")
    )
      setSpeedModes.add("Trick Room");
    if (
      setRoles.includes("Fast attacker") ||
      setRoles.includes("Tailwind setter") ||
      setRoles.includes("Icy Wind / Electroweb")
    )
      setSpeedModes.add("Fast");
    if (setSpeedModes.has("Fast") && setSpeedModes.has("Trick Room"))
      setSpeedModes.add("Mixed");
    const setSpeciesId: string = profile.battleOnly
      ? String(baseSpecies.id)
      : profile.speciesId;
    return [
      {
        id: `${profile.speciesId}-${formatId}-db-${itemIndex}`,
        speciesId: setSpeciesId,
        name: usageCount
          ? "High-rated ladder package"
          : "Legality-derived low-data package",
        formatIds: [formatId],
        ability,
        item,
        nature,
        evs,
        // Champions M-B requires maximum IVs; speed is controlled through Stat Points.
        ivs: undefined,
        moves: moves as [string, string, string, string],
        roles: setRoles,
        styleTags: [...setStyles],
        speedModes: [...setSpeedModes],
        confidence,
        source: {
          label: usageCount
            ? "Smogon high-rated Bo3 chaos"
            : "Pokémon Showdown legality data",
        },
        notes: [
          usageCount
            ? "Assembled deterministically from format-specific marginal usage with compatibility rules; full field correlations are not published in chaos data."
            : "Limited-data legal fallback; confidence remains low until observed set or tournament evidence is available.",
        ],
      } satisfies CompetitiveSet,
    ];
  });
}

type DatasetSelection = {
  dataset: typeof competitiveDatasets.$inferSelect;
  format: typeof formatTable.$inferSelect;
};

/** The newest ready dataset for a format — what the builder and generator want. */
async function selectNewestDataset(
  formatId: string,
): Promise<DatasetSelection | undefined> {
  const [selected] = await database()
    .select({ dataset: competitiveDatasets, format: formatTable })
    .from(competitiveDatasets)
    .innerJoin(formatTable, eq(competitiveDatasets.formatId, formatTable.id))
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
  return selected;
}

/** One exact dataset, whatever its status — what reproducing a saved team wants. */
async function selectDatasetById(
  datasetId: string,
): Promise<DatasetSelection | undefined> {
  const [selected] = await database()
    .select({ dataset: competitiveDatasets, format: formatTable })
    .from(competitiveDatasets)
    .innerJoin(formatTable, eq(competitiveDatasets.formatId, formatTable.id))
    .where(eq(competitiveDatasets.id, datasetId))
    .limit(1);
  return selected;
}

async function buildSnapshot(
  selected: DatasetSelection,
): Promise<CompetitiveSnapshot> {
  const db = database();
  const formatId = selected.format.id;
  const [profileRows, usageRows, rawOptions, teammateRows, threatRows] =
    await Promise.all([
      db
        .select({
          id: pokemonTable.id,
          nationalDex: pokemonTable.nationalDex,
          displayName: pokemonTable.displayName,
          baseSpeciesId: pokemonTable.baseSpeciesId,
          formName: pokemonTable.formName,
          types: pokemonTable.types,
          baseStats: pokemonTable.baseStats,
          canonicalData: pokemonTable.canonicalData,
          legalAbilities: formatPokemon.legalAbilities,
          legalMoves: formatPokemon.legalMoves,
          restricted: formatPokemon.restricted,
          mythical: formatPokemon.mythical,
        })
        .from(formatPokemon)
        .innerJoin(pokemonTable, eq(formatPokemon.pokemonId, pokemonTable.id))
        .where(
          and(
            eq(formatPokemon.formatId, formatId),
            eq(formatPokemon.legal, true),
          ),
        ),
      db
        .select()
        .from(pokemonUsageTable)
        .where(eq(pokemonUsageTable.datasetId, selected.dataset.id)),
      db
        .select()
        .from(optionUsageTable)
        .where(
          and(
            eq(optionUsageTable.datasetId, selected.dataset.id),
            gte(optionUsageTable.usage, 0.005),
          ),
        )
        .orderBy(desc(optionUsageTable.usage)),
      db
        .select()
        .from(teammateTable)
        .where(
          and(
            eq(teammateTable.datasetId, selected.dataset.id),
            gte(teammateTable.conditionalUsage, 0.01),
          ),
        )
        .orderBy(desc(teammateTable.lift)),
      db
        .select()
        .from(metaThreatTable)
        .where(eq(metaThreatTable.datasetId, selected.dataset.id))
        .orderBy(metaThreatTable.rank),
    ]);
  const optionsByPokemon = optionMap(rawOptions);
  const usageByPokemon = new Map(usageRows.map((row) => [row.pokemonId, row]));
  const validator = TeamValidator.get(formatId);
  const profiles = profileRows.map(profileFromRow);
  for (const profile of profiles) {
    const species = validator.dex.species.get(profile.speciesId);
    if (species.exists)
      profile.spriteUrl = `https://play.pokemonshowdown.com/sprites/dex/${species.spriteid}.png`;
  }
  const sets = profiles.flatMap((profile) =>
    coherentSets(
      profile,
      optionsByPokemon.get(profile.speciesId) ?? {},
      usageByPokemon.get(profile.speciesId)?.rawCount ?? 0,
      formatId,
      validator,
    ),
  );
  for (const profile of profiles)
    profile.setTemplateIds = sets
      .filter((set) =>
        profile.battleOnly
          ? set.id.startsWith(`${profile.speciesId}-`)
          : set.speciesId === profile.speciesId,
      )
      .map((set) => set.id);

  const species: SpeciesCompetitiveData[] = profiles.map((profile) => {
    const row = usageByPokemon.get(profile.speciesId);
    const options = optionsByPokemon.get(profile.speciesId) ?? {};
    return {
      speciesId: profile.speciesId,
      usage: {
        speciesId: profile.speciesId,
        usage: row?.usage ?? 0,
        rawCount: row?.rawCount ?? 0,
      },
      abilities: options.ability ?? [],
      items: options.item ?? [],
      moves: options.move ?? [],
      teraTypes: options.tera ?? [],
      natures: options.nature ?? [],
      spreads: options.spread ?? [],
      checksAndCounters: options.counter ?? [],
      roles: profile.roles,
    };
  });
  const format: VgcFormat = {
    id: selected.format.id,
    name: selected.format.name,
    generation: 9,
    game: "Pokémon Champions",
    rulesetLabel:
      "Official VGC double battles · open team sheets · bring 6, choose 4",
    showdownFormatId: selected.format.showdownFormatId ?? undefined,
    sourceLabel: "PostgreSQL verified competitive dataset",
    restrictedPokemonLimit: selected.format.restrictedLimit ?? undefined,
    mythicalAllowed: false,
    speciesClause: selected.format.speciesClause,
    itemClause: selected.format.itemClause,
    legalSpeciesIds: profiles.map((profile) => profile.speciesId),
    datasetStatus: selected.dataset.status === "ready" ? "ready" : "fallback",
  };
  const snapshot: CompetitiveSnapshot = {
    schemaVersion: 1,
    datasets: [
      {
        id: selected.dataset.id,
        format,
        month: selected.dataset.month,
        ratingCutoff: selected.dataset.ratingCutoff,
        sampleSize: selected.dataset.sampleSize,
        source: selected.dataset.source as "smogon-chaos",
        sourceUrl: selected.dataset.sourceUrl,
        importedAt: selected.dataset.importedAt.toISOString(),
        status: selected.dataset.status === "ready" ? "ready" : "failed",
      },
    ],
    profiles,
    sets,
    species,
    teammates: teammateRows.map((row) => ({
      speciesId: row.pokemonId,
      teammateId: row.teammateId,
      count: row.count,
      conditionalUsage: row.conditionalUsage,
      lift: row.lift,
      sampleSize: row.effectiveSampleSize,
    })),
    metaThreats: threatRows.map((row) => ({
      speciesId: row.pokemonId,
      usage: row.score,
      rawCount: Number((row.evidence as { rawCount?: number }).rawCount ?? 0),
    })),
  };
  cacheSnapshot(selected.dataset.id, snapshot);
  return snapshot;
}

/**
 * The newest ready dataset for a format. This is the right loader for building
 * and generating, where "current evidence" is what you want.
 */
export async function loadDatabaseSnapshot(
  formatId: string,
): Promise<CompetitiveSnapshot | undefined> {
  if (!process.env.DATABASE_URL) return undefined;
  const selected = await selectNewestDataset(formatId);
  if (!selected) return undefined;
  return readCachedSnapshot(selected.dataset.id) ?? buildSnapshot(selected);
}

/**
 * The exact dataset a saved artefact was built from, regardless of whether a
 * newer import has since superseded it. Invariant 8 requires this: regenerating
 * a playbook or replaying a battle against "the newest dataset" would silently
 * swap the evidence underneath it.
 */
export async function loadSnapshotForDataset(
  datasetId: string,
): Promise<CompetitiveSnapshot | undefined> {
  if (!process.env.DATABASE_URL) return undefined;
  const cached = readCachedSnapshot(datasetId);
  if (cached) return cached;
  const selected = await selectDatasetById(datasetId);
  if (!selected) return undefined;
  return buildSnapshot(selected);
}

export async function listDatabaseFormats() {
  if (!process.env.DATABASE_URL) return [];
  const db = database();
  const rows = await db
    .select({ dataset: competitiveDatasets, format: formatTable })
    .from(competitiveDatasets)
    .innerJoin(formatTable, eq(competitiveDatasets.formatId, formatTable.id))
    .where(eq(competitiveDatasets.status, "ready"))
    .orderBy(
      desc(competitiveDatasets.month),
      desc(competitiveDatasets.ratingCutoff),
    );
  const usageCounts = new Map(
    (
      await db
        .select({
          datasetId: pokemonUsageTable.datasetId,
          value: count(),
        })
        .from(pokemonUsageTable)
        .groupBy(pokemonUsageTable.datasetId)
    ).map((row) => [row.datasetId, row.value]),
  );
  return rows.map(({ dataset, format }) => ({
    id: dataset.id,
    format: {
      id: format.id,
      name: format.name,
      generation: 9,
      game: "Pokémon Champions",
      rulesetLabel:
        "Official VGC double battles · open team sheets · bring 6, choose 4",
      showdownFormatId: format.showdownFormatId ?? undefined,
      sourceLabel: "PostgreSQL verified competitive dataset",
      restrictedPokemonLimit: format.restrictedLimit ?? undefined,
      mythicalAllowed: false,
      speciesClause: format.speciesClause,
      itemClause: format.itemClause,
      datasetStatus: "ready" as const,
    } satisfies VgcFormat,
    month: dataset.month,
    ratingCutoff: dataset.ratingCutoff,
    sampleSize: dataset.sampleSize,
    pokemonWithCompetitiveData: usageCounts.get(dataset.id) ?? 0,
    status: "ready" as const,
    importedAt: dataset.importedAt.toISOString(),
  }));
}
