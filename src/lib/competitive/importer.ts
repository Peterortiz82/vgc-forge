import {
  CompetitiveSet,
  PokemonProfile,
  PokemonType,
  StatSpread,
} from "@/types/domain";
import { inferRoles } from "./roles";
import {
  CompetitiveDataset,
  CompetitiveSnapshot,
  OptionUsage,
  SpeciesCompetitiveData,
  TeammateRecord,
} from "./models";
import { toSpeciesId } from "./snapshot";

type ChaosEntry = Record<string, unknown>;
type ChaosDocument = {
  info?: Record<string, unknown>;
  data?: Record<string, ChaosEntry>;
};

const asNumber = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;
const asObject = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

function optionUsage(value: unknown): OptionUsage[] {
  const entries = Object.entries(asObject(value));
  const total = entries.reduce((sum, [, count]) => sum + asNumber(count), 0);
  return entries
    .map(([name, count]) => ({
      name,
      count: asNumber(count),
      usage: total ? asNumber(count) / total : 0,
    }))
    .filter(
      (entry) =>
        entry.count && entry.name.trim() && !entry.name.startsWith("Other"),
    )
    .sort((a, b) => b.usage - a.usage || a.name.localeCompare(b.name));
}

function counterUsage(value: unknown): OptionUsage[] {
  const entries = Object.entries(asObject(value)).map(([name, detail]) => {
    const object = asObject(detail);
    const count =
      asNumber(detail) ||
      asNumber(object.n) ||
      asNumber(object.ko) +
        asNumber(object.switched) +
        asNumber(object.counter);
    return { name, count };
  });
  const total = entries.reduce((sum, entry) => sum + entry.count, 0);
  return entries
    .filter((entry) => entry.count > 0)
    .map((entry) => ({ ...entry, usage: total ? entry.count / total : 0 }))
    .sort((a, b) => b.usage - a.usage || a.name.localeCompare(b.name));
}

function parseSpread(
  name: string,
): { nature: string; evs: StatSpread } | undefined {
  const match = name.match(
    /^(.+?):\s*(\d+)\/(\d+)\/(\d+)\/(\d+)\/(\d+)\/(\d+)$/,
  );
  if (!match) return undefined;
  return {
    nature: match[1],
    evs: {
      hp: Number(match[2]),
      atk: Number(match[3]),
      def: Number(match[4]),
      spa: Number(match[5]),
      spd: Number(match[6]),
      spe: Number(match[7]),
    },
  };
}

function bestName(options: OptionUsage[], fallback: string) {
  return options[0]?.name ?? fallback;
}

function setFromUsage(
  speciesId: string,
  entry: SpeciesCompetitiveData,
  formatId: string,
): CompetitiveSet {
  const spread = parseSpread(bestName(entry.spreads, "Serious: 0/0/0/0/0/0"));
  const moves = entry.moves.map((move) => move.name).slice(0, 4);
  while (moves.length < 4) moves.push("Protect");
  const roles = entry.roles;
  const types = [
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
  ] as const;
  const tera = bestName(entry.teraTypes, "Normal");
  return {
    id: `${speciesId}-${formatId}-usage`,
    speciesId,
    name: "Observed usage package",
    formatIds: [formatId],
    ability: bestName(entry.abilities, "Unknown"),
    item: bestName(entry.items, "Unknown"),
    teraType: (types.find(
      (type) => type.toLowerCase() === tera.toLowerCase(),
    ) ?? "Normal") as PokemonType,
    nature: spread?.nature ?? bestName(entry.natures, "Serious"),
    evs: spread?.evs ?? { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    moves: moves as [string, string, string, string],
    roles,
    styleTags: ["Balance"],
    speedModes: roles.includes("Trick Room attacker")
      ? ["Trick Room"]
      : ["Automatic"],
    confidence: "medium",
    source: { label: "Smogon chaos usage" },
    notes: [
      "Fields are assembled from marginal usage distributions; validate full set correlation before tournament use.",
    ],
  };
}

/** Parse a Smogon chaos document without assuming optional sections exist. */
export function normalizeChaos(
  raw: unknown,
  dataset: CompetitiveDataset,
  profiles: PokemonProfile[],
): CompetitiveSnapshot {
  const document = asObject(raw) as ChaosDocument;
  const data = asObject(document.data);
  if (!Object.keys(data).length)
    throw new Error("Chaos file has no Pokémon data section");
  const profileById = new Map(
    profiles.map((profile) => [profile.speciesId, profile]),
  );
  const species: SpeciesCompetitiveData[] = [];
  const teammates: TeammateRecord[] = [];
  const warnings: string[] = [];
  for (const [name, rawEntry] of Object.entries(data)) {
    const speciesId = toSpeciesId(name);
    const entry = asObject(rawEntry);
    const rawCount = asNumber(entry["Raw count"] ?? entry.raw);
    const usage = asNumber(entry.usage);
    const options = {
      abilities: optionUsage(entry.Abilities),
      items: optionUsage(entry.Items),
      moves: optionUsage(entry.Moves),
      teraTypes: optionUsage(entry["Tera Types"]),
      natures: optionUsage(entry.Natures),
      spreads: optionUsage(entry.Spreads),
      checksAndCounters: counterUsage(entry["Checks and Counters"]),
    };
    const profile = profileById.get(speciesId);
    if (!profile) {
      warnings.push(`Skipped ${name}: no PokéAPI/profile record is available.`);
      continue;
    }
    const roles = inferRoles(profile, options.moves, options.abilities);
    species.push({
      speciesId,
      usage: { speciesId, usage, rawCount },
      ...options,
      roles,
    });
    const conditional = optionUsage(entry.Teammates);
    for (const teammate of conditional) {
      const teammateId = toSpeciesId(teammate.name);
      teammates.push({
        speciesId,
        teammateId,
        count: Math.round(teammate.usage * rawCount),
        conditionalUsage: teammate.usage,
        lift: 0,
        sampleSize: rawCount,
      });
    }
  }
  if (!species.length)
    throw new Error(warnings[0] ?? "No recognized Pokémon in chaos file");
  const usageById = new Map(
    species.map((entry) => [entry.speciesId, entry.usage.usage]),
  );
  for (const teammate of teammates) {
    // Smooth tiny samples so a single observed partner cannot dominate.
    const global = usageById.get(teammate.teammateId) ?? 0;
    const smoothing = Math.min(1, teammate.sampleSize / 50);
    teammate.lift =
      (teammate.conditionalUsage * smoothing + global * (1 - smoothing)) /
      Math.max(global, 0.002);
  }
  const sets = species.map((entry) =>
    setFromUsage(entry.speciesId, entry, dataset.format.id),
  );
  const enrichedProfiles = profiles.map((profile) => {
    const usage = species.find(
      (entry) => entry.speciesId === profile.speciesId,
    );
    return usage
      ? {
          ...profile,
          roles: usage.roles.length ? usage.roles : profile.roles,
          setTemplateIds: [`${profile.speciesId}-${dataset.format.id}-usage`],
          legalAbilities: usage.abilities.map((ability) => ability.name),
          legalMoves: usage.moves.map((move) => move.name),
        }
      : profile;
  });
  if (warnings.length)
    console.warn(JSON.stringify({ event: "vgc_import_warnings", warnings }));
  return {
    schemaVersion: 1,
    datasets: [{ ...dataset, status: "ready" }],
    profiles: enrichedProfiles,
    sets,
    species,
    teammates,
    metaThreats: species
      .map((entry) => entry.usage)
      .sort((a, b) => b.usage - a.usage),
  };
}
