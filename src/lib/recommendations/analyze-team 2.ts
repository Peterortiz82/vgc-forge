import { evidence, profileById } from "@/data/seed";
import {
  PokemonProfile,
  Preferences,
  TeamAnalysis,
  TeamRole,
  TeamSlot,
  PokemonType,
} from "@/types/domain";
import { typeMultiplier } from "@/lib/pokemon/type-chart";

const essential: { label: string; roles: TeamRole[]; detail: string }[] = [
  {
    label: "Physical damage",
    roles: ["Physical attacker", "Bulky attacker"],
    detail: "At least one physical pressure source",
  },
  {
    label: "Special damage",
    roles: ["Special attacker"],
    detail: "At least one special pressure source",
  },
  {
    label: "Speed control",
    roles: ["Tailwind setter", "Icy Wind / Electroweb", "Trick Room setter"],
    detail: "A way to control turn order",
  },
  {
    label: "Support / disruption",
    roles: ["Fake Out", "Redirection", "Status disruption", "Intimidate"],
    detail: "Tools that create safe turns",
  },
  {
    label: "Defensive switching",
    roles: ["Defensive switch", "Pivoting", "Intimidate"],
    detail: "A resilient way to reposition",
  },
  {
    label: "Win condition",
    roles: ["Primary win condition", "Setup"],
    detail: "A clear path to close games",
  },
];

export function profilesForSlots(slots: TeamSlot[]): PokemonProfile[] {
  return slots.map((slot) => profileById[slot.speciesId]).filter(Boolean);
}

export function findMissingRoles(slots: TeamSlot[]): TeamRole[] {
  const roles = new Set(profilesForSlots(slots).flatMap((p) => p.roles));
  return [
    "Physical attacker",
    "Special attacker",
    "Tailwind setter",
    "Trick Room setter",
    "Defensive switch",
    "Primary win condition",
  ].filter((role) => !roles.has(role as TeamRole)) as TeamRole[];
}

export function analyzeTeam(
  slots: TeamSlot[],
  preferences: Preferences,
): TeamAnalysis {
  const profiles = profilesForSlots(slots);
  const roles = new Set(profiles.flatMap((p) => p.roles));
  const roleCoverage = essential.map((item) => {
    const hits = item.roles.filter((role) => roles.has(role));
    return {
      label: item.label,
      status: hits.length
        ? hits.length > 1
          ? "covered"
          : "partial"
        : "missing",
      detail: hits.length ? hits.join(" · ") : item.detail,
    } as TeamAnalysis["roleCoverage"][number];
  });
  const weaknesses = (
    Object.keys({
      Normal: 1,
      Fire: 1,
      Water: 1,
      Electric: 1,
      Grass: 1,
      Ice: 1,
      Fighting: 1,
      Poison: 1,
      Ground: 1,
      Flying: 1,
      Psychic: 1,
      Bug: 1,
      Rock: 1,
      Ghost: 1,
      Dragon: 1,
      Dark: 1,
      Steel: 1,
      Fairy: 1,
    }) as PokemonType[]
  )
    .map((type) => {
      const weak = profiles.filter(
        (p) => typeMultiplier(type, p.types) > 1,
      ).length;
      const resistant = profiles.filter(
        (p) =>
          typeMultiplier(type, p.types) > 0 &&
          typeMultiplier(type, p.types) < 1,
      ).length;
      const immune = profiles.filter(
        (p) => typeMultiplier(type, p.types) === 0,
      ).length;
      return {
        type,
        weak,
        resistant,
        immune,
        severity:
          weak >= 3 && resistant < 2 ? "high" : weak >= 2 ? "medium" : "low",
      } as TeamAnalysis["weaknesses"][number];
    })
    .filter((x) => x.weak > 0)
    .sort((a, b) => b.weak - a.weak || a.type.localeCompare(b.type));
  const fastest =
    [...profiles].sort((a, b) => b.baseStats.spe - a.baseStats.spe)[0] ??
    profileById["flutter-mane"];
  const slowest =
    [...profiles].sort((a, b) => a.baseStats.spe - b.baseStats.spe)[0] ??
    profileById["amoonguss"];
  const speedControl = profiles.flatMap((p) =>
    p.roles.filter((r) =>
      [
        "Tailwind setter",
        "Icy Wind / Electroweb",
        "Trick Room setter",
      ].includes(r),
    ),
  );
  const priorityUsers = profiles
    .filter((p) => p.roles.includes("Priority damage"))
    .map((p) => p.displayName);
  const highWeakness = weaknesses[0];
  const style =
    preferences.playstyle === "No preference"
      ? "balanced"
      : preferences.playstyle.toLowerCase();
  const summary = `A ${style} core with ${profiles.filter((p) => p.roles.includes("Physical attacker")).length ? "physical" : "special"} pressure and ${speedControl.length ? speedControl[0].replace(" setter", "") : "flexible"} speed planning.${highWeakness && highWeakness.weak >= 2 ? ` Watch repeated ${highWeakness.type} pressure across ${highWeakness.weak} members.` : " Keep positioning tight around your primary win condition."}`;
  const leads: TeamAnalysis["leads"] = [];
  const speed = profiles.find(
    (p) =>
      p.roles.includes("Tailwind setter") ||
      p.roles.includes("Icy Wind / Electroweb") ||
      p.roles.includes("Trick Room setter"),
  );
  const attacker = profiles.find(
    (p) =>
      p.roles.includes("Primary win condition") &&
      p.speciesId !== speed?.speciesId,
  );
  if (speed && attacker)
    leads.push({
      pair: `${speed.displayName} + ${attacker.displayName}`,
      purpose: `Establish ${speed.roles.includes("Trick Room setter") ? "room" : "speed control"} before your attacker takes over.`,
    });
  const support = profiles.find(
    (p) => p.roles.includes("Fake Out") || p.roles.includes("Redirection"),
  );
  const second = profiles.find(
    (p) =>
      p.roles.includes("Setup") || p.roles.includes("Primary win condition"),
  );
  if (support && second && support.speciesId !== speed?.speciesId)
    leads.push({
      pair: `${support.displayName} + ${second.displayName}`,
      purpose:
        "Use disruption or redirection to create a protected damage turn.",
    });
  if (profiles.length >= 2)
    leads.push({
      pair: `${profiles[0].displayName} + ${profiles[1].displayName}`,
      purpose:
        "A simple opening that keeps your options open while you read the matchup.",
    });
  return {
    roleCoverage,
    weaknesses: weaknesses.slice(0, 8),
    fastest,
    slowest,
    speedControl: [...new Set(speedControl)],
    priorityUsers,
    summary,
    leads: leads.slice(0, 3),
    missingRoles: findMissingRoles(slots),
  };
}

export function partnerScore(candidateId: string, slots: TeamSlot[]): number {
  return Math.max(
    ...slots.map(
      (slot) => evidence.teammateWeights[slot.speciesId]?.[candidateId] ?? 0,
    ),
    0,
  );
}
