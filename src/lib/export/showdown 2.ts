import { TeamSlot } from "@/types/domain";

const statLabels: Record<string, string> = {
  hp: "HP",
  atk: "Atk",
  def: "Def",
  spa: "SpA",
  spd: "SpD",
  spe: "Spe",
};
const natureBoost: Record<string, string> = {
  Adamant: "Atk",
  Modest: "SpA",
  Timid: "Spe",
  Jolly: "Spe",
  Careful: "SpD",
  Bold: "Def",
  Quiet: "SpA",
  Sassy: "SpD",
};

export function formatEvs(evs: TeamSlot["set"]["evs"]): string {
  return Object.entries(evs)
    .filter(([, value]) => value > 0)
    .map(([stat, value]) => `${value} ${statLabels[stat]}`)
    .join(" / ");
}
export function showdownSet(slot: TeamSlot): string {
  const set = slot.set;
  const lines = [
    `${
      slot.speciesId === "urshifu-rapid-strike"
        ? "Urshifu-Rapid-Strike"
        : set.speciesId === "flutter-mane"
          ? "Flutter Mane"
          : set.speciesId
              .split("-")
              .map((x) => x[0].toUpperCase() + x.slice(1))
              .join("-")
    } @ ${set.item}`,
    `Ability: ${set.ability}`,
    "Level: 50",
    `Tera Type: ${set.teraType}`,
    `EVs: ${formatEvs(set.evs)}`,
    `${set.nature} Nature`,
  ];
  const ivs = Object.entries(set.ivs ?? {})
    .filter(([, value]) => value !== 31)
    .map(([stat, value]) => `${value} ${statLabels[stat]}`);
  if (ivs.length) lines.push(`IVs: ${ivs.join(" / ")}`);
  lines.push(...set.moves.map((move) => `- ${move}`));
  return lines.join("\n");
}
export function exportTeam(slots: TeamSlot[]): string {
  return slots.map(showdownSet).join("\n\n");
}
