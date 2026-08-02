import { evidence, profileById, profiles, setById } from "@/data/seed";
import {
  Preferences,
  RecommendationBreakdown,
  TeamSlot,
  TeamAnalysis,
  CompetitiveSet,
  PokemonType,
} from "@/types/domain";
import {
  analyzeTeam,
  findMissingRoles,
  partnerScore,
  profilesForSlots,
} from "./analyze-team";
import { typeMultiplier } from "@/lib/pokemon/type-chart";
import { SCORE_WEIGHTS } from "./weights";

function scoreCandidate(
  candidate: (typeof profiles)[number],
  slots: TeamSlot[],
  preferences: Preferences,
  usedItems: Set<string>,
  seed = 0,
): RecommendationBreakdown {
  const current = profilesForSlots(slots);
  const currentRoles = new Set(current.flatMap((p) => p.roles));
  const missing = findMissingRoles(slots);
  const roleCoverageScore = Math.min(
    SCORE_WEIGHTS.role,
    candidate.roles.reduce(
      (sum, role) => sum + (missing.includes(role) ? 10 : 0),
      0,
    ),
  );
  const weaknesses = current
    .flatMap((p) => p.types)
    .filter(Boolean) as PokemonType[];
  const defensiveSynergyScore = Math.min(
    SCORE_WEIGHTS.defensive,
    current.reduce(
      (sum, p) =>
        sum +
        weaknesses.filter(
          (type) =>
            typeMultiplier(type, candidate.types) < 1 &&
            typeMultiplier(type, p.types) > 1,
        ).length,
      0,
    ) * 3,
  );
  const offensiveCoverageScore = Math.min(
    SCORE_WEIGHTS.offensive,
    (candidate.types.filter(Boolean) as PokemonType[]).reduce(
      (sum, type) =>
        sum + (current.some((p) => typeMultiplier(type, p.types) > 1) ? 3 : 0),
      0,
    ),
  );
  const playstyleScore =
    preferences.playstyle === "No preference"
      ? 10
      : candidate.styleTags.includes(preferences.playstyle)
        ? SCORE_WEIGHTS.playstyle
        : 2;
  const speedCompatible =
    preferences.speedMode === "Automatic" ||
    candidate.speedModes.includes(preferences.speedMode);
  const speedCompatibilityScore = speedCompatible ? 12 : 3;
  const partnerDataScore = Math.round(
    partnerScore(candidate.speciesId, slots) * SCORE_WEIGHTS.partner,
  );
  const duplicateRoles = candidate.roles.filter((r) =>
    currentRoles.has(r),
  ).length;
  const redundancyPenalty = Math.min(
    SCORE_WEIGHTS.duplicate,
    Math.max(0, duplicateRoles * 2 - 2),
  );
  const candidateWeaknesses = (candidate.types.filter(Boolean) as PokemonType[])
    .flatMap((type) =>
      current.map((p) => (typeMultiplier(type, p.types) > 1 ? type : null)),
    )
    .filter(Boolean).length;
  const sharedWeaknessPenalty = Math.min(
    SCORE_WEIGHTS.sharedWeakness,
    candidateWeaknesses * 3,
  );
  const item =
    setById[
      candidate.setTemplateIds.find(
        (id) => !usedItems.has(setById[id]?.item),
      ) ?? candidate.setTemplateIds[0]
    ];
  const itemConflictPenalty =
    item && usedItems.has(item.item) ? SCORE_WEIGHTS.item : 0;
  const totalScore =
    roleCoverageScore +
    defensiveSynergyScore +
    offensiveCoverageScore +
    playstyleScore +
    speedCompatibilityScore +
    partnerDataScore -
    redundancyPenalty -
    sharedWeaknessPenalty -
    itemConflictPenalty +
    (seed % 3);
  const reasons: string[] = [];
  if (missing.some((r) => candidate.roles.includes(r)))
    reasons.push(
      `Adds ${candidate.roles.find((r) => missing.includes(r))?.toLowerCase()} to cover a missing team need.`,
    );
  if (defensiveSynergyScore >= 6)
    reasons.push(
      "Adds useful resistances against pressure already affecting the core.",
    );
  if (speedCompatibilityScore >= 10)
    reasons.push(`Fits the ${preferences.speedMode.toLowerCase()} speed plan.`);
  if (partnerDataScore >= 8)
    reasons.push("Has strong sample teammate evidence with this core.");
  if (!reasons.length)
    reasons.push(
      "Keeps the team flexible while adding a different damage profile.",
    );
  const cautions: string[] = [];
  if (sharedWeaknessPenalty >= 6)
    cautions.push(
      "Adds another shared weakness; preserve your defensive pivot.",
    );
  if (redundancyPenalty >= 6)
    cautions.push(
      "Overlaps with an existing role, so protect its unique matchup value.",
    );
  return {
    candidateId: candidate.speciesId,
    totalScore,
    roleCoverageScore,
    defensiveSynergyScore,
    offensiveCoverageScore,
    speedCompatibilityScore,
    playstyleScore,
    partnerDataScore,
    redundancyPenalty,
    itemConflictPenalty,
    reasons: reasons.slice(0, 3),
    cautions: cautions.slice(0, 2),
  };
}

function chooseSet(
  speciesId: string,
  preferences: Preferences,
  usedItems: Set<string>,
): CompetitiveSet | undefined {
  const profile = profileById[speciesId];
  const options = profile.setTemplateIds
    .map((id) => setById[id])
    .filter((set): set is CompetitiveSet => Boolean(set));
  const chosen = options.sort(
    (a, b) =>
      (usedItems.has(a.item) ? 1 : 0) - (usedItems.has(b.item) ? 1 : 0) ||
      (preferences.playstyle !== "No preference"
        ? Number(!b.styleTags.includes(preferences.playstyle)) -
          Number(!a.styleTags.includes(preferences.playstyle))
        : 0),
  )[0];
  if (!chosen || !usedItems.has(chosen.item)) return chosen;
  const alternatives = chosen.roles.includes("Special attacker")
    ? ["Life Orb", "Choice Specs", "Covert Cloak"]
    : chosen.roles.includes("Trick Room setter")
      ? ["Mental Herb", "Focus Sash", "Safety Goggles"]
      : ["Clear Amulet", "Safety Goggles", "Covert Cloak", "Leftovers"];
  const item = alternatives.find((candidate) => !usedItems.has(candidate));
  return item
    ? {
        ...chosen,
        item,
        notes: [
          ...chosen.notes,
          `Alternative ${item} selected to respect Item Clause.`,
        ],
      }
    : chosen;
}

export function generateTeam(
  selected: TeamSlot[],
  preferences: Preferences,
  seed = 0,
): { slots: TeamSlot[]; analysis: TeamAnalysis } {
  const selectedItems = new Set<string>();
  let slots = selected.map((slot) => {
    const complete = slot.set.id.startsWith("placeholder-")
      ? chooseSet(slot.speciesId, preferences, selectedItems)
      : slot.set;
    if (complete) selectedItems.add(complete.item);
    return { ...slot, set: complete ?? slot.set, locked: true };
  });
  const usedItems = new Set(slots.map((slot) => slot.set.item));
  while (slots.length < 6) {
    const candidates = profiles
      .filter((p) => !slots.some((slot) => slot.speciesId === p.speciesId))
      .map((candidate) => ({
        candidate,
        breakdown: scoreCandidate(
          candidate,
          slots,
          preferences,
          usedItems,
          seed,
        ),
      }))
      .sort(
        (a, b) =>
          b.breakdown.totalScore - a.breakdown.totalScore ||
          a.candidate.dexNumber - b.candidate.dexNumber,
      );
    const pick =
      candidates[Math.min(seed, candidates.length - 1)] ?? candidates[0];
    if (!pick) break;
    const chosenSet = chooseSet(
      pick.candidate.speciesId,
      preferences,
      usedItems,
    );
    if (!chosenSet) break;
    slots = [
      ...slots,
      {
        speciesId: pick.candidate.speciesId,
        set: chosenSet,
        origin: "generated",
        locked: false,
        breakdown: pick.breakdown,
      },
    ];
    usedItems.add(chosenSet.item);
  }
  return { slots, analysis: analyzeTeam(slots, preferences) };
}

export function tryAnotherTeam(
  selected: TeamSlot[],
  preferences: Preferences,
  previousIds: string[],
  seed: number,
): { slots: TeamSlot[]; analysis: TeamAnalysis } {
  for (let offset = 1; offset < 8; offset++) {
    const result = generateTeam(selected, preferences, seed + offset);
    if (
      result.slots.length === 6 &&
      result.slots.map((s) => s.speciesId).join(",") !== previousIds.join(",")
    )
      return result;
  }
  return generateTeam(selected, preferences, seed + 1);
}
