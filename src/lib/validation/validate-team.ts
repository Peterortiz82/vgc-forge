import { profiles, setById } from "@/data/seed";
import {
  PokemonProfile,
  VgcFormat,
  TeamSlot,
  ValidationIssue,
} from "@/types/domain";
export type { ValidationIssue } from "@/types/domain";
const toId = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "");
export function validateTeam(
  slots: TeamSlot[],
  format: VgcFormat,
  catalog: PokemonProfile[] = profiles,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const profileMap = new Map(
    catalog.map((profile) => [profile.speciesId, profile]),
  );
  if (slots.length < 1 || slots.length > 6)
    issues.push({
      severity: "error",
      code: "TEAM_SIZE",
      message: "Choose between one and six Pokémon while editing.",
    });
  if (
    format.speciesClause &&
    new Set(slots.map((s) => s.speciesId)).size !== slots.length
  )
    issues.push({
      severity: "error",
      code: "SPECIES_CLAUSE",
      message: "Species Clause: duplicate species are not allowed.",
    });
  if (
    format.itemClause &&
    new Set(slots.map((s) => s.set.item)).size !== slots.length
  )
    issues.push({
      severity: "error",
      code: "ITEM_CLAUSE",
      message: "Item Clause: every held item must be unique.",
    });
  const restricted = slots.filter(
    (slot) => profileMap.get(slot.speciesId)?.restricted,
  );
  if (
    format.restrictedPokemonLimit !== undefined &&
    restricted.length > format.restrictedPokemonLimit
  )
    issues.push({
      severity: "error",
      code: "RESTRICTED_LIMIT",
      message: `This format allows at most ${format.restrictedPokemonLimit} restricted Pokémon.`,
    });
  slots.forEach((slot, index) => {
    const set = slot.set;
    const profile = profileMap.get(slot.speciesId);
    if (!profile)
      issues.push({
        severity: "error",
        code: "UNKNOWN_SPECIES",
        message: "This Pokémon is not available in the loaded catalog.",
        slot: index,
      });
    if (
      format.legalSpeciesIds &&
      !format.legalSpeciesIds.includes(slot.speciesId)
    )
      issues.push({
        severity: "error",
        code: "ILLEGAL_SPECIES",
        message: `${slot.speciesId} is not legal in ${format.name}.`,
        slot: index,
      });
    if (profile?.mythical && format.mythicalAllowed === false)
      issues.push({
        severity: "error",
        code: "MYTHICAL_RESTRICTION",
        message: `${profile.displayName} is restricted by this format.`,
        slot: index,
      });
    if (
      profile?.legalAbilities?.length &&
      !profile.legalAbilities.some(
        (ability) => toId(ability) === toId(set.ability),
      )
    )
      issues.push({
        severity: "error",
        code: "ILLEGAL_ABILITY",
        message: `${set.ability} is not a supported legal ability for ${profile.displayName} in this dataset.`,
        slot: index,
        field: "ability",
      });
    if (
      profile?.legalMoves?.length &&
      set.moves.some(
        (move) =>
          !profile.legalMoves?.some(
            (legalMove) => toId(legalMove) === toId(move),
          ),
      )
    )
      issues.push({
        severity: "error",
        code: "ILLEGAL_MOVE",
        message: `One or more moves are not supported for ${profile.displayName} by the loaded format data.`,
        slot: index,
        field: "moves",
      });
    const total = Object.values(set.evs).reduce((a, b) => a + b, 0);
    if (
      total > 510 ||
      Object.values(set.evs).some(
        (v) => !Number.isInteger(v) || v < 0 || v > 252,
      )
    )
      issues.push({
        severity: "error",
        code: "EV_LIMIT",
        message:
          "EVs must be whole numbers from 0–252 and total no more than 510.",
        slot: index,
        field: "evs",
      });
    if (set.item.startsWith("Choice") && set.moves.includes("Protect"))
      issues.push({
        severity: "error",
        code: "CHOICE_PROTECT",
        message:
          "Choice-item sets cannot use Protect in a coherent competitive package.",
        slot: index,
        field: "moves",
      });
    if (new Set(set.moves).size !== 4)
      issues.push({
        severity: "error",
        code: "MOVE_COUNT",
        message: "A set needs four distinct moves.",
        slot: index,
        field: "moves",
      });
    if (
      set.item === "Assault Vest" &&
      set.moves.some((m) =>
        [
          "Protect",
          "Taunt",
          "Trick",
          "Will-O-Wisp",
          "Spore",
          "Tailwind",
          "Trick Room",
          "Recover",
        ].includes(m),
      )
    )
      issues.push({
        severity: "error",
        code: "ASSAULT_VEST",
        message: "Assault Vest sets cannot use non-attacking moves.",
        slot: index,
        field: "moves",
      });
    if (
      !setById[set.id] &&
      !set.id.includes("-usage") &&
      !set.id.includes("-db-")
    )
      issues.push({
        severity: "warning",
        code: "CUSTOM_SET",
        message:
          "This customized set is structurally checked; verify official legality separately.",
        slot: index,
      });
  });
  return issues;
}
