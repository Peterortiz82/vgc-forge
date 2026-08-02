import { profileById, profiles, setById } from "@/data/seed";
import {
  Preferences,
  RecommendationBreakdown,
  TeamAnalysis,
  TeamSlot,
  CompetitiveSet,
  PokemonType,
} from "@/types/domain";
import { analyzeTeam, findMissingRoles, partnerScore } from "./analyze-team";
import { typeMultiplier } from "@/lib/pokemon/type-chart";
import { SCORE_WEIGHTS } from "./weights";
function score(
  p: (typeof profiles)[number],
  slots: TeamSlot[],
  pref: Preferences,
  used: Set<string>,
  seed: number,
  catalog: typeof profiles,
  catalogSets: Record<string, CompetitiveSet>,
): RecommendationBreakdown {
  const profileMap = Object.fromEntries(
    catalog.map((profile) => [profile.speciesId, profile]),
  );
  const current = slots.map((s) => profileMap[s.speciesId]).filter(Boolean),
    missing = findMissingRoles(slots, catalog),
    roles = new Set(current.flatMap((x) => x.roles)),
    weaknesses = current
      .flatMap((x) => x.types)
      .filter(Boolean) as PokemonType[],
    role = Math.min(30, p.roles.filter((r) => missing.includes(r)).length * 10),
    defensive = Math.min(
      25,
      current.reduce(
        (n, x) =>
          n +
          weaknesses.filter(
            (type) =>
              typeMultiplier(type, p.types) < 1 &&
              typeMultiplier(type, x.types) > 1,
          ).length,
        0,
      ) * 3,
    ),
    offensive = Math.min(
      15,
      (p.types.filter(Boolean) as PokemonType[]).filter((type) =>
        current.some((x) => typeMultiplier(type, x.types) > 1),
      ).length * 3,
    ),
    playstyle =
      pref.playstyle === "No preference"
        ? 10
        : p.styleTags.includes(pref.playstyle)
          ? 20
          : 2,
    speed =
      pref.speedMode === "Automatic" || p.speedModes.includes(pref.speedMode)
        ? 12
        : 3,
    partner = Math.round(partnerScore(p.speciesId, slots) * 15),
    duplicate = Math.min(
      12,
      Math.max(0, p.roles.filter((r) => roles.has(r)).length * 2 - 2),
    ),
    shared = Math.min(
      20,
      (p.types.filter(Boolean) as PokemonType[]).reduce(
        (n, type) =>
          n + current.filter((x) => typeMultiplier(type, x.types) > 1).length,
        0,
      ) * 2,
    ),
    chosen = catalogSets[p.setTemplateIds[0]],
    item = chosen && used.has(chosen.item) ? 30 : 0;
  const reasons: string[] = [];
  if (role)
    reasons.push(
      `Adds ${p.roles.find((r) => missing.includes(r))?.toLowerCase()} to cover a missing team need.`,
    );
  if (defensive >= 6)
    reasons.push(
      "Adds useful resistances against pressure already affecting the core.",
    );
  if (speed >= 10)
    reasons.push(`Fits the ${pref.speedMode.toLowerCase()} speed plan.`);
  if (!reasons.length)
    reasons.push(
      "Keeps the team flexible while adding a different damage profile.",
    );
  const cautions =
    shared >= 6
      ? ["Adds another shared weakness; preserve your defensive pivot."]
      : [];
  return {
    candidateId: p.speciesId,
    totalScore:
      role +
      defensive +
      offensive +
      playstyle +
      speed +
      partner -
      duplicate -
      shared -
      item +
      (seed % 3),
    roleCoverageScore: role,
    defensiveSynergyScore: defensive,
    offensiveCoverageScore: offensive,
    speedCompatibilityScore: speed,
    playstyleScore: playstyle,
    partnerDataScore: partner,
    redundancyPenalty: duplicate,
    itemConflictPenalty: item,
    reasons,
    cautions,
  };
}
function chooseSet(
  id: string,
  used: Set<string>,
  catalog: typeof profiles,
  catalogSets: Record<string, CompetitiveSet>,
): CompetitiveSet | undefined {
  const profile = catalog.find((entry) => entry.speciesId === id);
  const base =
    catalogSets[profile?.setTemplateIds[0] ?? ""] ??
    setById[profileById[id]?.setTemplateIds[0] ?? ""];
  if (!base || !used.has(base.item)) return base;
  const alt = base.roles.includes("Special attacker")
    ? ["Life Orb", "Covert Cloak"]
    : base.roles.includes("Trick Room setter")
      ? ["Mental Herb", "Focus Sash"]
      : ["Clear Amulet", "Safety Goggles", "Covert Cloak", "Leftovers"];
  const item = alt.find((x) => !used.has(x));
  return item
    ? {
        ...base,
        item,
        notes: [
          ...base.notes,
          `Alternative ${item} selected to respect Item Clause.`,
        ],
      }
    : base;
}
export function generateTeam(
  selected: TeamSlot[],
  preferences: Preferences,
  seed = 0,
  catalog: typeof profiles = profiles,
  catalogSets: Record<string, CompetitiveSet> = setById,
): { slots: TeamSlot[]; analysis: TeamAnalysis } {
  const used = new Set<string>();
  let slots = selected.map((slot) => {
    const set = slot.set.id.startsWith("placeholder-")
      ? chooseSet(slot.speciesId, used, catalog, catalogSets)
      : slot.set;
    if (set) used.add(set.item);
    return { ...slot, set: set ?? slot.set, locked: true };
  });
  while (slots.length < 6) {
    const choices = catalog
      .filter((p) => !slots.some((s) => s.speciesId === p.speciesId))
      .map((p) => ({
        p,
        b: score(p, slots, preferences, used, seed, catalog, catalogSets),
      }))
      .sort(
        (a, b) =>
          b.b.totalScore - a.b.totalScore || a.p.dexNumber - b.p.dexNumber,
      );
    const pick = choices[Math.min(seed, choices.length - 1)] ?? choices[0];
    if (!pick) break;
    const set = chooseSet(pick.p.speciesId, used, catalog, catalogSets);
    if (!set) break;
    used.add(set.item);
    slots = [
      ...slots,
      {
        speciesId: pick.p.speciesId,
        set,
        origin: "generated",
        locked: false,
        breakdown: pick.b,
      },
    ];
  }
  return { slots, analysis: analyzeTeam(slots, preferences, catalog) };
}
export function tryAnotherTeam(
  selected: TeamSlot[],
  preferences: Preferences,
  previousIds: string[],
  seed: number,
  catalog: typeof profiles = profiles,
  catalogSets: Record<string, CompetitiveSet> = setById,
) {
  for (let i = 1; i < 8; i++) {
    const r = generateTeam(
      selected,
      preferences,
      seed + i,
      catalog,
      catalogSets,
    );
    if (
      r.slots.length === 6 &&
      r.slots.map((s) => s.speciesId).join(",") !== previousIds.join(",")
    )
      return r;
  }
  return generateTeam(selected, preferences, seed + 1, catalog, catalogSets);
}
