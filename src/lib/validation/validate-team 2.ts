import { profileById, setById } from "@/data/seed";
import { VgcFormat, TeamSlot, ValidationIssue } from "@/types/domain";

export type { ValidationIssue } from "@/types/domain";

export function validateTeam(
  slots: TeamSlot[],
  format: VgcFormat,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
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
  slots.forEach((slot, index) => {
    if (!profileById[slot.speciesId])
      issues.push({
        severity: "error",
        code: "UNKNOWN_SPECIES",
        message: "This Pokémon is not available in the fallback dataset.",
        slot: index,
      });
    const set = slot.set;
    const totalEvs = Object.values(set.evs).reduce((a, b) => a + b, 0);
    if (
      totalEvs > 510 ||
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
      set.moves.some((move) =>
        [
          "Protect",
          "Taunt",
          "Trick",
          "Will-O-Wisp",
          "Spore",
          "Tailwind",
          "Trick Room",
          "Recover",
        ].includes(move),
      )
    )
      issues.push({
        severity: "error",
        code: "ASSAULT_VEST",
        message: "Assault Vest sets cannot use non-attacking moves.",
        slot: index,
        field: "moves",
      });
    if (!setById[set.id])
      issues.push({
        severity: "warning",
        code: "CUSTOM_SET",
        message:
          "This customized set is structurally checked; verify official legality separately.",
        slot: index,
      });
  });
  if (slots.length === 6 && slots.some((s) => !s.set))
    issues.push({
      severity: "error",
      code: "INCOMPLETE_SET",
      message: "Every team member needs a complete set.",
    });
  return issues;
}
