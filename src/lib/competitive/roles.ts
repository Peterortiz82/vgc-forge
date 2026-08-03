import { PokemonProfile, TeamRole } from "@/types/domain";
import { OptionUsage } from "./models";

const normalized = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, "");
const includes = (options: OptionUsage[], terms: string[]) =>
  options.some((option) =>
    terms.some((term) => normalized(option.name).includes(normalized(term))),
  );

/** Infer roles only from supplied moves, abilities, stats and observed usage. */
export function inferRoles(
  profile: Pick<PokemonProfile, "baseStats">,
  moves: OptionUsage[],
  abilities: OptionUsage[],
): TeamRole[] {
  const roles = new Set<TeamRole>();
  if (profile.baseStats.atk >= profile.baseStats.spa + 15)
    roles.add("Physical attacker");
  if (profile.baseStats.spa >= profile.baseStats.atk + 15)
    roles.add("Special attacker");
  if (Math.abs(profile.baseStats.atk - profile.baseStats.spa) < 15)
    roles.add("Mixed attacker");
  if (profile.baseStats.spe >= 100) roles.add("Fast attacker");
  if (profile.baseStats.spe <= 60) roles.add("Trick Room attacker");
  if (
    profile.baseStats.hp + profile.baseStats.def + profile.baseStats.spd >=
    260
  )
    roles.add("Bulky attacker");
  if (includes(moves, ["tailwind", "icy wind", "electroweb", "trick room"]))
    roles.add("Speed-control support");
  if (includes(moves, ["tailwind"])) roles.add("Tailwind setter");
  if (includes(moves, ["trick room"])) roles.add("Trick Room setter");
  if (includes(moves, ["icy wind", "electroweb"]))
    roles.add("Icy Wind / Electroweb");
  if (includes(moves, ["fake out"])) roles.add("Fake Out");
  if (includes(moves, ["follow me"])) roles.add("Follow Me");
  if (includes(moves, ["rage powder"])) roles.add("Rage Powder");
  if (includes(moves, ["follow me", "rage powder"])) roles.add("Redirection");
  if (includes(moves, ["wide guard"])) roles.add("Wide Guard");
  if (includes(moves, ["quick guard"])) roles.add("Quick Guard");
  if (includes(moves, ["taunt"])) roles.add("Taunt");
  if (includes(moves, ["haze"])) roles.add("Haze");
  if (includes(moves, ["clear smog"])) roles.add("Clear Smog");
  if (includes(moves, ["haze", "clear smog"])) roles.add("Haze / stat reset");
  if (includes(moves, ["spore", "hypnosis", "sleep powder"]))
    roles.add("Sleep pressure");
  if (
    includes(moves, [
      "taunt",
      "will-o-wisp",
      "thunder wave",
      "spore",
      "hypnosis",
      "sleep powder",
      "encore",
      "disable",
    ])
  )
    roles.add("Status disruption");
  if (includes(moves, ["helping hand"])) roles.add("Helping Hand");
  if (includes(moves, ["encore"])) roles.add("Encore");
  if (includes(moves, ["disable"])) roles.add("Disable");
  if (includes(moves, ["recover", "roost", "pollen puff", "life dew"]))
    roles.add("Recovery support");
  if (
    includes(moves, [
      "swords dance",
      "nasty plot",
      "calm mind",
      "bulk up",
      "dragon dance",
      "quiver dance",
    ])
  ) {
    roles.add("Setup sweeper");
    roles.add("Setup");
  }
  if (
    includes(moves, [
      "aqua jet",
      "bullet punch",
      "extreme speed",
      "grassy glide",
      "ice shard",
      "shadow sneak",
      "sucker punch",
    ])
  )
    roles.add("Priority damage");
  if (includes(moves, ["volt switch", "u-turn", "flip turn", "parting shot"]))
    roles.add("Pivoting");
  if (includes(moves, ["reflect", "light screen", "aurora veil"]))
    roles.add("Screens");
  if (includes(moves, ["last respects"])) roles.add("Secondary win condition");
  if (includes(abilities, ["intimidate"])) roles.add("Intimidate");
  if (
    includes(abilities, ["drizzle", "drought", "sand stream", "snow warning"])
  )
    roles.add("Weather setter");
  if (includes(abilities, ["surge"])) roles.add("Terrain setter");
  if (
    includes(abilities, [
      "sand rush",
      "chlorophyll",
      "swift swim",
      "slush rush",
    ])
  )
    roles.add("Weather abuser");
  return [...roles];
}
