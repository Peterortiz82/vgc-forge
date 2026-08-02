import {
  PokemonProfile,
  PokemonType,
  CompetitiveSet,
  StatSpread,
  TeamRole,
  PlaystyleTag,
  SpeedMode,
} from "@/types/domain";

export const POKEAPI_BASE_URL = "https://pokeapi.co/api/v2";

export type PokeApiListEntry = { name: string; url: string; dexNumber: number };
export type PokeApiPokemon = {
  id: number;
  name: string;
  abilities: { ability: { name: string }; is_hidden: boolean; slot: number }[];
  moves: { move: { name: string } }[];
  stats: { base_stat: number; stat: { name: string } }[];
  types: { slot: number; type: { name: string } }[];
  sprites?: {
    other?: { "official-artwork"?: { front_default: string | null } };
  };
};

export type LivePokemon = { profile: PokemonProfile; set: CompetitiveSet };

const typeNames = new Set<string>([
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

const titleCase = (value: string) =>
  value
    .split("-")
    .map((part) => (part ? `${part[0].toUpperCase()}${part.slice(1)}` : part))
    .join(" ");
const displayName = (value: string) =>
  value === "indeedee-f"
    ? "Indeedee-F"
    : value === "urshifu-rapid-strike"
      ? "Urshifu-Rapid-Strike"
      : value === "urshifu-single-strike"
        ? "Urshifu-Single-Strike"
        : titleCase(value);
const moveName = (value: string) => titleCase(value);
const abilityName = (value: string) => titleCase(value);
const normalizedMoveNames = (pokemon: PokeApiPokemon) =>
  pokemon.moves.map(({ move }) => move.name);

function getStats(pokemon: PokeApiPokemon): StatSpread {
  const values = Object.fromEntries(
    pokemon.stats.map(({ base_stat, stat }) => [stat.name, base_stat]),
  ) as Record<string, number>;
  return {
    hp: values.hp ?? 0,
    atk: values.attack ?? 0,
    def: values.defense ?? 0,
    spa: values["special-attack"] ?? 0,
    spd: values["special-defense"] ?? 0,
    spe: values.speed ?? 0,
  };
}

function deriveRoles(
  stats: StatSpread,
  moves: string[],
  abilities: string[],
): TeamRole[] {
  const roles = new Set<TeamRole>();
  if (stats.atk >= stats.spa + 20) roles.add("Physical attacker");
  if (stats.spa >= stats.atk + 20) roles.add("Special attacker");
  if (stats.atk < stats.spa + 20 && stats.spa < stats.atk + 20)
    roles.add("Bulky attacker");
  if (stats.spe >= 100) roles.add("Fast attacker");
  if (stats.spe <= 60) roles.add("Trick Room attacker");
  if (stats.hp + stats.def + stats.spd >= 260) roles.add("Defensive switch");
  if (stats.atk >= 100 || stats.spa >= 100) roles.add("Primary win condition");
  if (moves.includes("fake-out")) roles.add("Fake Out");
  if (moves.includes("tailwind")) roles.add("Tailwind setter");
  if (moves.includes("trick-room")) roles.add("Trick Room setter");
  if (moves.includes("icy-wind") || moves.includes("electroweb"))
    roles.add("Icy Wind / Electroweb");
  if (moves.includes("rage-powder") || moves.includes("follow-me"))
    roles.add("Redirection");
  if (moves.includes("wide-guard")) roles.add("Wide Guard");
  if (
    moves.includes("spore") ||
    moves.includes("taunt") ||
    moves.includes("will-o-wisp") ||
    moves.includes("thunder-wave")
  )
    roles.add("Status disruption");
  if (
    moves.includes("u-turn") ||
    moves.includes("parting-shot") ||
    moves.includes("volt-switch")
  )
    roles.add("Pivoting");
  if (abilities.includes("intimidate")) roles.add("Intimidate");
  if (
    abilities.includes("drizzle") ||
    abilities.includes("drought") ||
    abilities.includes("sand-stream") ||
    abilities.includes("snow-warning")
  )
    roles.add("Weather setter");
  if (
    abilities.includes("psychic-surge") ||
    abilities.includes("grassy-surge") ||
    abilities.includes("misty-surge") ||
    abilities.includes("electric-surge")
  )
    roles.add("Terrain setter");
  if (!roles.size) roles.add("Bulky attacker");
  return [...roles];
}

function deriveStyleTags(stats: StatSpread, roles: TeamRole[]): PlaystyleTag[] {
  const tags: PlaystyleTag[] = [];
  if (stats.spe >= 100) tags.push("Hyper offense");
  if (stats.hp + stats.def + stats.spd >= 260) tags.push("Balance");
  if (
    roles.includes("Trick Room attacker") ||
    roles.includes("Trick Room setter")
  )
    tags.push("Trick Room");
  if (roles.includes("Weather setter")) tags.push("Weather");
  if (!tags.length) tags.push("Balance");
  return [...new Set(tags)];
}

function deriveSpeedModes(stats: StatSpread, roles: TeamRole[]): SpeedMode[] {
  if (stats.spe <= 60) return ["Trick Room"];
  if (stats.spe >= 100) return ["Fast"];
  return roles.includes("Tailwind setter")
    ? ["Fast", "Automatic"]
    : ["Automatic"];
}

function chooseMoves(
  pokemon: PokeApiPokemon,
  roles: TeamRole[],
): [string, string, string, string] {
  const names = normalizedMoveNames(pokemon);
  const preferred = [
    ...(roles.includes("Trick Room setter") ? ["trick-room"] : []),
    ...(roles.includes("Tailwind setter") ? ["tailwind"] : []),
    ...(roles.includes("Fake Out") ? ["fake-out"] : []),
    "protect",
    ...(roles.includes("Physical attacker")
      ? ["close-combat", "flare-blitz", "u-turn"]
      : []),
    ...(roles.includes("Special attacker")
      ? ["moonblast", "shadow-ball", "icy-wind"]
      : []),
  ];
  const chosen = [...new Set([...preferred, ...names])].filter((name) =>
    names.includes(name),
  );
  const fallbacks = ["Protect", "Tackle", "Helping Hand", "Substitute"];
  while (chosen.length < 4) chosen.push(fallbacks[chosen.length]);
  return chosen.slice(0, 4).map(moveName) as [string, string, string, string];
}

export function profileFromPokeApi(pokemon: PokeApiPokemon): LivePokemon {
  const stats = getStats(pokemon);
  const moves = normalizedMoveNames(pokemon);
  const abilities = pokemon.abilities
    .sort((a, b) => a.slot - b.slot)
    .map(({ ability }) => ability.name);
  const roles = deriveRoles(stats, moves, abilities);
  const types = pokemon.types
    .sort((a, b) => a.slot - b.slot)
    .map(({ type }) => titleCase(type.name))
    .filter((type): type is PokemonType => typeNames.has(type)) as [
    PokemonType,
    PokemonType?,
  ];
  const safeTypes: [PokemonType, PokemonType?] = [
    types[0] ?? "Normal",
    types[1],
  ];
  const item = "Leftovers";
  const setId = `${pokemon.name}-pokeapi`;
  const set: CompetitiveSet = {
    id: setId,
    speciesId: pokemon.name,
    name: "PokéAPI canonical set",
    formatIds: ["gen9-vgc-sandbox"],
    ability: abilityName(abilities[0] ?? "—"),
    item,
    teraType: safeTypes[0],
    nature:
      stats.spe <= 60 ? "Brave" : stats.spa > stats.atk ? "Timid" : "Jolly",
    evs:
      stats.spe <= 60
        ? {
            hp: 252,
            atk: 0,
            def: 4,
            spa: stats.spa > stats.atk ? 252 : 0,
            spd: 0,
            spe: 0,
          }
        : {
            hp: 4,
            atk: stats.spa > stats.atk ? 0 : 252,
            def: 0,
            spa: stats.spa > stats.atk ? 252 : 0,
            spd: 0,
            spe: 252,
          },
    moves: chooseMoves(pokemon, roles),
    roles,
    styleTags: deriveStyleTags(stats, roles),
    speedModes: deriveSpeedModes(stats, roles),
    confidence: "low",
    source: { label: "PokéAPI v2 canonical Pokémon data" },
    notes: [
      "Generated from canonical PokéAPI typing, base stats, abilities, and move data. PokéAPI does not provide current VGC usage or competitive set evidence.",
    ],
  };
  const profile: PokemonProfile = {
    speciesId: pokemon.name,
    displayName: displayName(pokemon.name),
    dexNumber: pokemon.id,
    types: safeTypes,
    baseStats: stats,
    roles,
    styleTags: set.styleTags,
    speedModes: set.speedModes,
    setTemplateIds: [setId],
    commonPartnerIds: [],
    spriteUrl:
      pokemon.sprites?.other?.["official-artwork"]?.front_default ?? undefined,
  };
  return { profile, set };
}

export async function fetchLivePokemonList(): Promise<PokeApiListEntry[]> {
  const response = await fetch("/api/pokemon");
  if (!response.ok) throw new Error("PokeAPI catalog unavailable");
  const payload = (await response.json()) as { results: PokeApiListEntry[] };
  return payload.results;
}

export async function fetchLivePokemon(name: string): Promise<LivePokemon> {
  const response = await fetch(`/api/pokemon/${encodeURIComponent(name)}`);
  if (!response.ok) throw new Error("PokéAPI details unavailable");
  return response.json() as Promise<LivePokemon>;
}
