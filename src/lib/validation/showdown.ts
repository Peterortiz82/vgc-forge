import { TeamValidator } from "pokemon-showdown";
import { TeamSlot } from "@/types/domain";

/** Pokémon Showdown is the executable legality mirror; official rules remain authoritative. */
export function validateWithShowdown(slots: TeamSlot[], formatId: string) {
  const validator = TeamValidator.get(formatId);
  if (!validator.format.exists)
    return [`Pokémon Showdown does not recognize format ${formatId}.`];
  const team = slots.map((slot) => ({
    name: "",
    species: slot.set.speciesId,
    item: slot.set.item,
    ability: slot.set.ability,
    moves: [...slot.set.moves],
    nature: slot.set.nature,
    evs: slot.set.evs,
    ivs: {
      hp: 31,
      atk: 31,
      def: 31,
      spa: 31,
      spd: 31,
      spe: 31,
      ...slot.set.ivs,
    },
    gender: "",
    shiny: false,
    level: 50,
    happiness: 255,
    pokeball: "",
    hpType: "",
    gigantamax: false,
    dynamaxLevel: 10,
    teraType: slot.set.teraType ?? "",
  }));
  return validator.validateTeam(
    team as Parameters<typeof validator.validateTeam>[0],
    { removeNicknames: true },
  );
}
