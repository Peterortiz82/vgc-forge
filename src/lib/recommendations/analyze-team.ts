import { evidence, profileById, profiles } from "@/data/seed";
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
    roles: [
      "Primary win condition",
      "Secondary win condition",
      "Setup",
      "Setup sweeper",
    ],
    detail: "A clear path to close games",
  },
];
export function profilesForSlots(
  slots: TeamSlot[],
  catalog: PokemonProfile[] = profiles,
): PokemonProfile[] {
  const profileMap = Object.fromEntries(
    catalog.map((profile) => [profile.speciesId, profile]),
  );
  return slots.map((slot) => profileMap[slot.speciesId]).filter(Boolean);
}
export function findMissingRoles(
  slots: TeamSlot[],
  catalog: PokemonProfile[] = profiles,
): TeamRole[] {
  const roles = new Set(
    profilesForSlots(slots, catalog).flatMap((p) => p.roles),
  );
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
  catalog: PokemonProfile[] = profiles,
): TeamAnalysis {
  const ps = profilesForSlots(slots, catalog),
    roles = new Set(ps.flatMap((p) => p.roles));
  const roleCoverage = essential.map((x) => {
    const hits = x.roles.filter((r) => roles.has(r));
    return {
      label: x.label,
      status: hits.length > 1 ? "covered" : hits.length ? "partial" : "missing",
      detail: hits.length ? hits.join(" · ") : x.detail,
    } as TeamAnalysis["roleCoverage"][number];
  });
  const all = [
    "Normal",
    "Fire",
    "Water",
    "Electric",
    "Grass",
    "Ice",
    "Fighting",
    "Poison",
    "Ground",
    "Flying",
    "Psychic",
    "Bug",
    "Rock",
    "Ghost",
    "Dragon",
    "Dark",
    "Steel",
    "Fairy",
  ] as PokemonType[];
  const weaknesses = all
    .map((type) => {
      const weak = ps.filter((p) => typeMultiplier(type, p.types) > 1).length,
        resistant = ps.filter(
          (p) =>
            typeMultiplier(type, p.types) > 0 &&
            typeMultiplier(type, p.types) < 1,
        ).length,
        immune = ps.filter((p) => typeMultiplier(type, p.types) === 0).length;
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
      [...ps].sort((a, b) => b.baseStats.spe - a.baseStats.spe)[0] ??
      profileById["flutter-mane"],
    slowest =
      [...ps].sort((a, b) => a.baseStats.spe - b.baseStats.spe)[0] ??
      profileById["amoonguss"];
  const speedControl = [
      ...new Set(
        ps.flatMap((p) =>
          p.roles.filter((r) =>
            [
              "Tailwind setter",
              "Icy Wind / Electroweb",
              "Trick Room setter",
            ].includes(r),
          ),
        ),
      ),
    ],
    priorityUsers = ps
      .filter((p) => p.roles.includes("Priority damage"))
      .map((p) => p.displayName);
  const high = weaknesses[0];
  const style =
    preferences.playstyle === "No preference"
      ? "balanced"
      : preferences.playstyle.toLowerCase();
  const summary = `A ${style} core with mixed damage and ${speedControl.length ? speedControl[0].replace(" setter", "") : "flexible"} speed planning.${high && high.weak >= 2 ? ` Watch repeated ${high.type} pressure across ${high.weak} members.` : " Keep positioning tight around your primary win condition."}`;
  const leads =
    ps.length > 1
      ? [
          {
            pair: `${ps[0].displayName} + ${ps[1].displayName}`,
            purpose:
              "A simple opening that keeps your options open while you read the matchup.",
          },
        ]
      : [];
  return {
    roleCoverage,
    weaknesses: weaknesses.slice(0, 8),
    fastest,
    slowest,
    speedControl,
    priorityUsers,
    summary,
    leads,
    missingRoles: findMissingRoles(slots, catalog),
  };
}
export function partnerScore(candidateId: string, slots: TeamSlot[]) {
  return Math.max(
    ...slots.map(
      (s) => evidence.teammateWeights[s.speciesId]?.[candidateId] ?? 0,
    ),
    0,
  );
}
