import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { Dex } from "@pkmn/dex";
import { z } from "zod";
import { normalizeChaos } from "../src/lib/competitive/importer";
import {
  CompetitiveDataset,
  CompetitiveSnapshot,
} from "../src/lib/competitive/models";
import { fallbackSnapshot, toSpeciesId } from "../src/lib/competitive/snapshot";
import { PokemonProfile, PokemonType, VgcFormat } from "../src/types/domain";

const argument = (name: string) => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
};
const target = path.join(process.cwd(), "src/data/snapshots/current.json");
const historyDir = path.join(process.cwd(), "src/data/snapshots/history");
const typeNames = new Set<PokemonType>([
  "Normal",
  "Fire",
  "Water",
  "Electric",
  "Grass",
  "Ice",
  "Fighting",
  "Poison",
  "Ground",
  "Flying",
  "Psychic",
  "Bug",
  "Rock",
  "Ghost",
  "Dragon",
  "Dark",
  "Steel",
  "Fairy",
]);

function profilesForChaos(raw: unknown, generation: number): PokemonProfile[] {
  const data =
    raw && typeof raw === "object" && "data" in raw
      ? ((raw as { data?: Record<string, unknown> }).data ?? {})
      : {};
  const dex = Dex.forGen(generation);
  return Object.keys(data).flatMap((name) => {
    const species = dex.species.get(name);
    if (
      !species.exists ||
      !species.types.every((type) => typeNames.has(type as PokemonType))
    )
      return [];
    const types = species.types as unknown as [PokemonType, PokemonType?];
    return [
      {
        speciesId: toSpeciesId(species.id),
        displayName: species.name,
        dexNumber: species.num,
        types: [types[0], types[1]],
        baseStats: species.baseStats,
        roles: [],
        styleTags: ["Balance"],
        speedModes: ["Automatic"],
        setTemplateIds: [],
        commonPartnerIds: [],
      },
    ];
  });
}

function generationFromArguments() {
  const explicit = Number(argument("--generation"));
  if (Number.isInteger(explicit) && explicit >= 1 && explicit <= 9)
    return explicit;
  const fromFormat = (argument("--format") ?? "").match(/^gen(\d)/i);
  return fromFormat ? Number(fromFormat[1]) : 9;
}

function formatFromArguments(generation: number): VgcFormat {
  const id = argument("--format") ?? "gen9-vgc-sandbox";
  return {
    id,
    name: argument("--format-name") ?? id,
    generation,
    game: argument("--game") ?? `Pokémon Generation ${generation}`,
    rulesetLabel:
      "Imported from Smogon chaos; verify official regulation legality.",
    showdownFormatId: id,
    sourceLabel: "Smogon monthly chaos statistics",
    speciesClause: true,
    itemClause: true,
    restrictedPokemonLimit: Number(argument("--restricted-limit") ?? 2),
    mythicalAllowed: false,
  };
}

async function loadRaw() {
  const input = argument("--input");
  const url = argument("--url");
  if (input) return JSON.parse(await readFile(path.resolve(input), "utf8"));
  if (url) {
    const response = await fetch(url);
    if (!response.ok)
      throw new Error(`Download failed (${response.status}) for ${url}`);
    return response.json();
  }
  return undefined;
}

async function writeSnapshot(snapshot: CompetitiveSnapshot) {
  await mkdir(historyDir, { recursive: true });
  const data = `${JSON.stringify(snapshot, null, 2)}\n`;
  // Retain every successful monthly/rating snapshot before updating the pointer.
  await writeFile(
    path.join(historyDir, `${snapshot.datasets[0].id}.json`),
    data,
  );
  const temporary = `${target}.tmp`;
  await writeFile(temporary, data);
  await rename(temporary, target);
}

async function main() {
  const raw = await loadRaw();
  if (!raw) {
    // No-op mode stays network-free for CI and confirms a non-empty fallback.
    const snapshot = fallbackSnapshot;
    const schema = z.object({
      schemaVersion: z.literal(1),
      datasets: z.array(z.object({ id: z.string() })).min(1),
      profiles: z.array(z.object({ speciesId: z.string() })).min(1),
      sets: z.array(z.object({ id: z.string() })).min(1),
    });
    schema.parse(snapshot);
    console.log(
      `VGC data snapshot ready: ${snapshot.profiles.length} fallback profiles. Supply --url or --input to import Smogon chaos data.`,
    );
    return;
  }
  const generation = generationFromArguments();
  const format = formatFromArguments(generation);
  const month = argument("--month") ?? new Date().toISOString().slice(0, 7);
  const ratingCutoff = Number(argument("--rating") ?? 0);
  const sampleSize = Number(argument("--sample-size") ?? 0);
  const dataset: CompetitiveDataset = {
    id: `${format.id}-${month}-${ratingCutoff || "all"}`.replace(
      /[^a-z0-9-]/gi,
      "-",
    ),
    format,
    month,
    ratingCutoff,
    sampleSize,
    source: "smogon-chaos",
    sourceUrl: argument("--url"),
    importedAt: new Date().toISOString(),
    status: "ready",
  };
  const profiles = profilesForChaos(raw, generation);
  if (!profiles.length)
    throw new Error(
      `No valid Generation ${generation} species could be resolved from the chaos data.`,
    );
  const snapshot = normalizeChaos(raw, dataset, profiles);
  snapshot.datasets[0].sampleSize ||= snapshot.species.reduce(
    (sum, entry) => sum + entry.usage.rawCount,
    0,
  );
  await writeSnapshot(snapshot);
  console.log(
    `Imported ${snapshot.species.length} Pokémon and ${snapshot.teammates.length} teammate records for ${format.id} (${month}, ${ratingCutoff || "all"}).`,
  );
}

main().catch((error) => {
  // Existing current.json is intentionally untouched on a failed/malformed import.
  console.error(
    JSON.stringify({
      event: "vgc_import_failed",
      reason: error instanceof Error ? error.message : String(error),
    }),
  );
  process.exitCode = 1;
});
