import { CompetitiveSet, PokemonType, StatSpread } from "@/types/domain";
import type { BattleMember } from "@/lib/arena/types";

/**
 * Fixtures for the simulator-backed tests.
 *
 * Hand-written rather than loaded from the database: unit tests must run without
 * Postgres (that is why `buildGeneratedTeamRecord` is a pure function), and the
 * whole point of these sets is that they are fixed, so an assertion about a damage
 * roll stays true when next month's usage data lands.
 */

export const FORMAT_ID = "gen9championsvgc2026regmb";

const set = (
  speciesId: string,
  overrides: Partial<CompetitiveSet> & {
    moves: [string, string, string, string];
  },
): CompetitiveSet => ({
  id: `${speciesId}-test`,
  speciesId,
  name: "Test set",
  formatIds: [FORMAT_ID],
  ability: "",
  item: "",
  nature: "Serious",
  evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
  roles: [],
  styleTags: ["Balance"],
  speedModes: ["Automatic"],
  confidence: "high",
  notes: [],
  ...overrides,
});

const member = (
  speciesId: string,
  displayName: string,
  spec: Partial<CompetitiveSet> & { moves: [string, string, string, string] },
): BattleMember => ({
  speciesId,
  displayName,
  set: set(speciesId, spec),
});

export const KINGAMBIT = member("kingambit", "Kingambit", {
  ability: "Defiant",
  item: "Black Glasses",
  nature: "Adamant",
  evs: { hp: 2, atk: 32, def: 0, spa: 0, spd: 0, spe: 32 },
  moves: ["Kowtow Cleave", "Iron Head", "Sucker Punch", "Protect"],
  roles: ["Physical attacker"],
});

export const INCINEROAR = member("incineroar", "Incineroar", {
  ability: "Intimidate",
  item: "Sitrus Berry",
  nature: "Careful",
  evs: { hp: 32, atk: 0, def: 0, spa: 0, spd: 32, spe: 0 },
  moves: ["Fake Out", "Flare Blitz", "Knock Off", "Parting Shot"],
  roles: ["Fake Out", "Intimidate"],
});

export const WHIMSICOTT = member("whimsicott", "Whimsicott", {
  ability: "Prankster",
  item: "Focus Sash",
  nature: "Timid",
  evs: { hp: 2, atk: 0, def: 0, spa: 32, spd: 0, spe: 32 },
  moves: ["Tailwind", "Moonblast", "Encore", "Protect"],
  roles: ["Tailwind setter", "Speed-control support"],
});

export const TORKOAL = member("torkoal", "Torkoal", {
  ability: "Drought",
  item: "Charcoal",
  nature: "Modest",
  evs: { hp: 32, atk: 0, def: 0, spa: 32, spd: 2, spe: 0 },
  moves: ["Eruption", "Heat Wave", "Body Press", "Protect"],
  roles: ["Weather setter"],
});

export const GARCHOMP = member("garchomp", "Garchomp", {
  ability: "Rough Skin",
  item: "Life Orb",
  nature: "Jolly",
  evs: { hp: 2, atk: 32, def: 0, spa: 0, spd: 0, spe: 32 },
  moves: ["Earthquake", "Rock Slide", "Dragon Claw", "Protect"],
  roles: ["Physical attacker"],
});

export const SINISTCHA = member("sinistcha", "Sinistcha", {
  ability: "Hospitality",
  item: "Colbur Berry",
  nature: "Bold",
  evs: { hp: 32, atk: 0, def: 4, spa: 0, spd: 30, spe: 0 },
  moves: ["Matcha Gotcha", "Shadow Ball", "Rage Powder", "Protect"],
  roles: ["Redirection", "Recovery support"],
});

/** A four-Pokémon side, which is what this format actually brings. */
export const PLAYER_TEAM: BattleMember[] = [
  KINGAMBIT,
  WHIMSICOTT,
  INCINEROAR,
  GARCHOMP,
];

export const OPPONENT_TEAM: BattleMember[] = [
  TORKOAL,
  SINISTCHA,
  GARCHOMP,
  INCINEROAR,
];

/** Minimal profile shape for the modules that only need stats and roles. */
export const profileFor = (
  speciesId: string,
  displayName: string,
  baseStats: StatSpread,
  types: [PokemonType, PokemonType?],
  roles: CompetitiveSet["roles"] = [],
) => ({
  speciesId,
  displayName,
  dexNumber: 1,
  types,
  baseStats,
  roles,
  styleTags: ["Balance" as const],
  speedModes: ["Automatic" as const],
  setTemplateIds: [],
  commonPartnerIds: [],
});
