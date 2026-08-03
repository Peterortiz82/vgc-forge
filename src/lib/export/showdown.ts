import { TeamSlot } from "@/types/domain";
const labels: Record<string, string> = {
  hp: "HP",
  atk: "Atk",
  def: "Def",
  spa: "SpA",
  spd: "SpD",
  spe: "Spe",
};
export function formatEvs(evs: TeamSlot["set"]["evs"]) {
  return Object.entries(evs)
    .filter(([, v]) => v > 0)
    .map(([k, v]) => `${v} ${labels[k]}`)
    .join(" / ");
}
export function showdownSet(slot: TeamSlot) {
  const set = slot.set;
  const name =
    set.speciesId === "flutter-mane"
      ? "Flutter Mane"
      : set.speciesId
          .split("-")
          .map((x) => x[0].toUpperCase() + x.slice(1))
          .join("-");
  const lines = [
    `${name} @ ${set.item}`,
    `Ability: ${set.ability}`,
    "Level: 50",
  ];
  if (set.teraType) lines.push(`Tera Type: ${set.teraType}`);
  lines.push(`EVs: ${formatEvs(set.evs)}`, `${set.nature} Nature`);
  const ivs = Object.entries(set.ivs ?? {})
    .filter(([, v]) => v !== 31)
    .map(([k, v]) => `${v} ${labels[k]}`);
  if (ivs.length) lines.push(`IVs: ${ivs.join(" / ")}`);
  lines.push(...set.moves.map((m) => `- ${m}`));
  return lines.join("\n");
}
export function exportTeam(slots: TeamSlot[]) {
  return slots.map(showdownSet).join("\n\n");
}
