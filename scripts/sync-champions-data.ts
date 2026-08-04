import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { TeamValidator } from "pokemon-showdown";
import type { Species } from "pokemon-showdown/dist/sim/dex-species";
import { closeDatabase, database } from "../src/db/client";
import { argument, flag, monthArgument, numberArgument } from "./lib/args";
import {
  competitiveDatasets,
  formatPokemon,
  formats,
  games,
  metaThreats,
  optionUsage,
  pokemon,
  pokemonUsage,
  sourceRecords,
  teammateStats,
} from "../src/db/schema";
import { normalizeChaos } from "../src/lib/competitive/importer";
import { CompetitiveDataset, OptionUsage } from "../src/lib/competitive/models";
import {
  PokemonProfile,
  PokemonType,
  StatSpread,
  VgcFormat,
} from "../src/types/domain";

// Defaults describe the current regulation; every one is overridable so a
// monthly refresh is a flag change, not a code change.
const FORMAT_ID = argument("--format") ?? "gen9championsvgc2026regmb";
const FORMAT_NAME =
  argument("--format-name") ?? "Pokémon Champions VGC 2026 Regulation M-B";
/**
 * The format name as the installed pokemon-showdown package spells it. The
 * import refuses to run unless this matches exactly, which is what keeps
 * legality data derived rather than hand-maintained.
 */
const SHOWDOWN_FORMAT_NAME =
  argument("--showdown-format-name") ?? "[Gen 9 Champions] VGC 2026 Reg M-B";
const MONTH = monthArgument("--month", "2026-07");
const RATING = numberArgument("--rating", 1760);
// Both month and rating are part of the chaos filename, so the URL is built
// after the arguments are resolved.
const CHAOS_URL =
  argument("--chaos-url") ??
  `https://www.smogon.com/stats/${MONTH}/chaos/${FORMAT_ID}bo3-${RATING}.json`;
const DRY_RUN = flag("--dry-run");
const OFFICIAL_RULES_URL =
  "https://mcdn.pokemon.com/pokemon-prod/raw/upload/v1/live/static-assets/content-assets/cms2/pdf/play-pokemon/rules/play-pokemon-vgc-tournament-handbook-en.pdf";
const OFFICIAL_REGULATION_URL =
  "https://www.pokemon.com/us/features/pokemon-champions-regulation-m-b-double-battles-overview";
const SHOWDOWN_FORMAT_URL =
  "https://github.com/smogon/pokemon-showdown/blob/master/config/formats.ts";

const sha256 = (value: string | Uint8Array) =>
  createHash("sha256").update(value).digest("hex");

function profileFromSpecies(species: Species): PokemonProfile {
  return {
    speciesId: species.id,
    displayName: species.name,
    dexNumber: species.num,
    types: species.types as [PokemonType, PokemonType?],
    baseStats: species.baseStats as StatSpread,
    roles: [],
    styleTags: ["Balance"],
    speedModes: ["Automatic"],
    setTemplateIds: [],
    commonPartnerIds: [],
  };
}

function learnsetFor(
  validator: ReturnType<typeof TeamValidator.get>,
  speciesId: string,
) {
  const moves = new Set<string>();
  let current = validator.dex.species.get(speciesId);
  const visited = new Set<string>();
  while (current.exists && !visited.has(current.id)) {
    visited.add(current.id);
    const learnset = validator.dex.species.getLearnsetData(current.id).learnset;
    Object.keys(learnset ?? {}).forEach((move) => moves.add(move));
    const parent = validator.dex.species.learnsetParent(current, true);
    if (!parent) break;
    current = parent;
  }
  return [...moves].sort();
}

function options(
  datasetId: string,
  pokemonId: string,
  type: "move" | "item" | "ability" | "nature" | "spread" | "tera" | "counter",
  values: OptionUsage[],
) {
  return values.map((value) => ({
    datasetId,
    pokemonId,
    type,
    option: value.name,
    usage: value.usage,
    count: value.count,
  }));
}

async function fetchText(url: string) {
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`Source returned ${response.status}: ${url}`);
  return response.text();
}

async function main() {
  const [chaosText, officialRules, officialRegulation, showdownFormat] =
    await Promise.all([
      fetchText(CHAOS_URL),
      fetchText(OFFICIAL_RULES_URL),
      fetchText(OFFICIAL_REGULATION_URL),
      fetchText(SHOWDOWN_FORMAT_URL),
    ]);
  const raw = JSON.parse(chaosText) as {
    info?: { "number of battles"?: number };
    data?: Record<string, unknown>;
  };
  const validator = TeamValidator.get(FORMAT_ID);
  if (
    !validator.format.exists ||
    validator.format.name !== SHOWDOWN_FORMAT_NAME
  )
    throw new Error(
      `Installed Pokémon Showdown does not contain ${FORMAT_ID} as "${SHOWDOWN_FORMAT_NAME}".`,
    );

  const legalSpecies = validator.dex.species
    .all()
    .filter(
      (species: Species) =>
        species.exists &&
        species.num > 0 &&
        !species.isNonstandard &&
        !validator.ruleTable.isBannedSpecies(
          species,
          validator.dex.species.get(species.baseSpecies),
        ),
    );
  const profileMap = new Map<string, PokemonProfile>(
    legalSpecies.map((species: Species) => [
      species.id,
      profileFromSpecies(species),
    ]),
  );
  for (const name of Object.keys(raw.data ?? {})) {
    const species = validator.dex.species.get(name);
    if (species.exists && !profileMap.has(species.id))
      profileMap.set(species.id, profileFromSpecies(species));
  }

  const rulesHash = sha256(
    `${sha256(officialRules)}:${sha256(officialRegulation)}:${sha256(showdownFormat)}`,
  );
  const format: VgcFormat = {
    id: FORMAT_ID,
    name: FORMAT_NAME,
    generation: 9,
    game: "Pokémon Champions",
    rulesetLabel:
      "Official Play! Pokémon double battles · open team sheets · bring 6, choose 4",
    showdownFormatId: FORMAT_ID,
    sourceLabel: "Official Pokémon rules + Pokémon Showdown format mirror",
    restrictedPokemonLimit: 0,
    mythicalAllowed: false,
    speciesClause: true,
    itemClause: true,
    datasetStatus: "ready",
  };
  const dataset: CompetitiveDataset = {
    id: `${FORMAT_ID}-${MONTH}-${RATING}`,
    format,
    month: MONTH,
    ratingCutoff: RATING,
    sampleSize: raw.info?.["number of battles"] ?? 0,
    source: "smogon-chaos",
    sourceUrl: CHAOS_URL,
    importedAt: new Date().toISOString(),
    status: "ready",
  };
  const snapshot = normalizeChaos(raw, dataset, [...profileMap.values()]);
  const contentHash = sha256(chaosText);

  if (DRY_RUN) {
    console.log(
      JSON.stringify(
        {
          event: "champions_import_dry_run",
          formatId: FORMAT_ID,
          month: MONTH,
          ratingCutoff: RATING,
          chaosUrl: CHAOS_URL,
          sampleSize: dataset.sampleSize,
          legalSpecies: profileMap.size,
          speciesWithUsage: snapshot.species.length,
          contentHash,
          rulesHash,
        },
        null,
        2,
      ),
    );
    return;
  }

  const db = database();

  await db.transaction(async (tx) => {
    await tx
      .insert(games)
      .values({
        id: "pokemon-champions",
        name: "Pokémon Champions",
        generation: 9,
        platform: "Nintendo Switch / Switch 2 / mobile",
        current: true,
      })
      .onConflictDoUpdate({
        target: games.id,
        set: { current: true, platform: "Nintendo Switch / Switch 2 / mobile" },
      });
    await tx
      .insert(formats)
      .values({
        id: FORMAT_ID,
        gameId: "pokemon-champions",
        name: FORMAT_NAME,
        regulation: "M-B",
        showdownFormatId: FORMAT_ID,
        officialRulesUrl: OFFICIAL_RULES_URL,
        validFrom: new Date("2026-06-17T00:00:00Z"),
        teamSize: 6,
        bringSize: 4,
        speciesClause: true,
        itemClause: true,
        restrictedLimit: 0,
        openTeamSheet: true,
        active: true,
        rulesHash,
        rules: {
          battleType: "doubles",
          level: 50,
          platform: "pokemon-champions",
          officialRegulationUrl: OFFICIAL_REGULATION_URL,
          showdownFormat: FORMAT_ID,
          bestOfThreeEvidenceFormat: `${FORMAT_ID}bo3`,
        },
        verifiedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: formats.id,
        set: { active: true, rulesHash, verifiedAt: new Date() },
      });

    const sources = [
      {
        kind: "official" as const,
        label: "Play! Pokémon VGC Tournament Handbook",
        url: OFFICIAL_RULES_URL,
        contentHash: sha256(officialRules),
        authoritative: true,
      },
      {
        kind: "official" as const,
        label: "Official Pokémon Champions Regulation M-B overview",
        url: OFFICIAL_REGULATION_URL,
        contentHash: sha256(officialRegulation),
        authoritative: true,
      },
      {
        kind: "showdown" as const,
        label: "Pokémon Showdown format implementation",
        url: SHOWDOWN_FORMAT_URL,
        contentHash: sha256(showdownFormat),
        authoritative: false,
      },
    ];
    for (const source of sources)
      await tx
        .insert(sourceRecords)
        .values({ formatId: FORMAT_ID, retrievedAt: new Date(), ...source })
        .onConflictDoNothing();

    for (const species of legalSpecies) {
      await tx
        .insert(pokemon)
        .values({
          id: species.id,
          nationalDex: species.num,
          displayName: species.name,
          baseSpeciesId: validator.dex.toID(species.baseSpecies),
          formName: species.forme || null,
          types: species.types,
          baseStats: species.baseStats,
          canonicalData: {
            abilities: species.abilities,
            battleOnly: species.battleOnly,
            requiredItem: species.requiredItem,
            requiredItems: species.requiredItems,
          },
        })
        .onConflictDoUpdate({
          target: pokemon.id,
          set: {
            displayName: species.name,
            types: species.types,
            baseStats: species.baseStats,
          },
        });
      await tx
        .insert(formatPokemon)
        .values({
          formatId: FORMAT_ID,
          pokemonId: species.id,
          legal: true,
          restricted: validator.ruleTable.isRestrictedSpecies(species),
          mythical: species.tags?.includes("Mythical") ?? false,
          legalAbilities: Object.values(species.abilities),
          legalMoves: learnsetFor(validator, species.id),
        })
        .onConflictDoUpdate({
          target: [formatPokemon.formatId, formatPokemon.pokemonId],
          set: {
            legal: true,
            legalAbilities: Object.values(species.abilities),
            legalMoves: learnsetFor(validator, species.id),
          },
        });
    }

    const existing = await tx
      .select({ id: competitiveDatasets.id })
      .from(competitiveDatasets)
      .where(
        and(
          eq(competitiveDatasets.formatId, FORMAT_ID),
          eq(competitiveDatasets.contentHash, contentHash),
        ),
      )
      .limit(1);
    if (existing[0]) {
      console.log(`Dataset already imported as ${existing[0].id}.`);
      return;
    }
    const [created] = await tx
      .insert(competitiveDatasets)
      .values({
        formatId: FORMAT_ID,
        source: "smogon-chaos",
        month: MONTH,
        ratingCutoff: RATING,
        sampleSize: dataset.sampleSize,
        sourceUrl: CHAOS_URL,
        contentHash,
        status: "ready",
      })
      .returning({ id: competitiveDatasets.id });

    const known = new Set(
      legalSpecies.map((species: Species) => species.id as string),
    );
    for (const entry of snapshot.species) {
      if (!known.has(entry.speciesId)) continue;
      await tx.insert(pokemonUsage).values({
        datasetId: created.id,
        pokemonId: entry.speciesId,
        usage: entry.usage.usage,
        rawCount: entry.usage.rawCount,
      });
      const rows = [
        ...options(created.id, entry.speciesId, "ability", entry.abilities),
        ...options(created.id, entry.speciesId, "item", entry.items),
        ...options(created.id, entry.speciesId, "move", entry.moves),
        ...options(created.id, entry.speciesId, "tera", entry.teraTypes),
        ...options(created.id, entry.speciesId, "nature", entry.natures),
        ...options(created.id, entry.speciesId, "spread", entry.spreads),
        ...options(
          created.id,
          entry.speciesId,
          "counter",
          entry.checksAndCounters,
        ),
      ];
      for (let index = 0; index < rows.length; index += 200)
        await tx.insert(optionUsage).values(rows.slice(index, index + 200));
    }
    const teammateRows = snapshot.teammates
      .filter(
        (entry) => known.has(entry.speciesId) && known.has(entry.teammateId),
      )
      .map((entry) => ({
        datasetId: created.id,
        pokemonId: entry.speciesId,
        teammateId: entry.teammateId,
        count: entry.count,
        conditionalUsage: entry.conditionalUsage,
        lift: entry.lift,
        effectiveSampleSize: entry.sampleSize,
      }));
    for (let index = 0; index < teammateRows.length; index += 200)
      await tx
        .insert(teammateStats)
        .values(teammateRows.slice(index, index + 200));
    const threatRows = snapshot.metaThreats
      .filter((entry) => known.has(entry.speciesId))
      .slice(0, 50)
      .map((entry, index) => ({
        datasetId: created.id,
        pokemonId: entry.speciesId,
        rank: index + 1,
        score: entry.usage,
        evidence: { usage: entry.usage, rawCount: entry.rawCount },
      }));
    if (threatRows.length) await tx.insert(metaThreats).values(threatRows);
  });

  console.log(
    JSON.stringify({
      event: "champions_data_ready",
      format: FORMAT_ID,
      legalSpeciesAndForms: legalSpecies.length,
      pokemonWithUsage: snapshot.species.length,
      battles: dataset.sampleSize,
      month: MONTH,
      ratingCutoff: RATING,
      contentHash,
    }),
  );
}

main()
  .then(() => closeDatabase())
  .catch(async (error) => {
    console.error(
      JSON.stringify({
        event: "champions_data_import_failed",
        reason: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      }),
    );
    await closeDatabase();
    process.exitCode = 1;
  });
