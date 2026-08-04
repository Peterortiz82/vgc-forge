import { typeMultiplier } from "@/lib/pokemon/type-chart";
import { CompetitiveSnapshot, TeammateRecord } from "@/lib/competitive/models";
import { selectPreferredDataset } from "@/lib/competitive/snapshot";
import {
  CompetitiveSet,
  Preferences,
  PokemonProfile,
  PokemonType,
  TeamRole,
  TeamSlot,
  VgcFormat,
} from "@/types/domain";
import { validateTeam } from "@/lib/validation/validate-team";
import { validateWithShowdown } from "@/lib/validation/showdown";
import { VGC_SCORE_WEIGHTS } from "./weights";

/**
 * Stamped onto every persisted team so a saved recommendation can be traced
 * back to the scoring rules that produced it. Bump on any change to
 * VGC_SCORE_WEIGHTS or candidate selection.
 */
export const GENERATOR_VERSION = "1.0.0";

export type RecommendationMode =
  "tournament-proven" | "balanced" | "favorite-focused";
export type GeneratorRequest = {
  pokemon: string;
  format: string;
  mode?: RecommendationMode;
  preferences?: Partial<Preferences>;
};
export type CandidateScore = {
  pokemon: string;
  scores: {
    teammateSynergy: number;
    roleCoverage: number;
    defensiveSynergy: number;
    offensiveCoverage: number;
    metaCoverage: number;
    setConfidence: number;
    speedControl: number;
    preferenceFit: number;
    globalPopularityPenalty: number;
  };
  finalScore: number;
};
export type RecommendedMember = TeamSlot & {
  isSelected: boolean;
  profile: PokemonProfile;
  roles: TeamRole[];
  primaryRole?: TeamRole;
  reason: string;
};
export type GeneratedVgcTeam = {
  selectedPokemon: string;
  anchorPokemonId: string;
  format: string;
  generatorVersion: string;
  /** Mean candidate score for the winning team; distinct from `confidence`. */
  score: number;
  dataSource: {
    datasetId: string;
    /** "fallback" means the dataset is synthetic and cannot be persisted. */
    source: "smogon-chaos" | "fallback" | "tournament";
    month: string;
    ratingCutoff: number;
    sampleSize: number;
    label: string;
  };
  confidence: {
    score: number;
    label:
      | "High confidence"
      | "Moderate confidence"
      | "Experimental"
      | "Limited data";
  };
  archetype: string;
  mode: RecommendationMode;
  preferences: Preferences;
  team: RecommendedMember[];
  commonLeads: { pair: string; purpose: string }[];
  commonBringFours: string[][];
  strengths: string[];
  weaknesses: string[];
  difficultMatchups: string[];
  debug: { candidates: CandidateScore[]; validation: string[] };
};

const allTypes: PokemonType[] = [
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
];
const profileTypes = (profile: PokemonProfile): PokemonType[] =>
  profile.types.filter((type): type is PokemonType => Boolean(type));
const hasRole = (profiles: PokemonProfile[], roles: TeamRole[]) =>
  profiles.some((profile) =>
    roles.some((role) => profile.roles.includes(role)),
  );
const mean = (values: number[]) =>
  values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : 0;
const defaultPreferences: Preferences = {
  playstyle: "No preference",
  speedMode: "Automatic",
  risk: "Consistent",
};

function isLegal(profile: PokemonProfile, format: VgcFormat) {
  if (
    format.legalSpeciesIds &&
    !format.legalSpeciesIds.includes(profile.speciesId)
  )
    return false;
  if (profile.mythical && format.mythicalAllowed === false) return false;
  return true;
}

function bestSet(
  profile: PokemonProfile,
  sets: CompetitiveSet[],
  usedItems: Set<string>,
  preferences: Preferences,
) {
  const available = sets
    .filter(
      (set) =>
        set.speciesId === profile.speciesId ||
        set.id.startsWith(`${profile.speciesId}-`),
    )
    .sort((a, b) => {
      const confidence = { high: 4, medium: 3, low: 2, sample: 1 };
      return (
        setPreferenceScore(profile, b, preferences) -
          setPreferenceScore(profile, a, preferences) ||
        confidence[b.confidence] - confidence[a.confidence] ||
        a.id.localeCompare(b.id)
      );
    });
  const direct = available.find((set) => !usedItems.has(set.item));
  if (direct) return direct;
  // The offline sample catalog has one illustrative set per species. A bounded
  // item swap keeps that fallback structurally legal, and is clearly labeled.
  const sample = available.find((set) => set.confidence === "sample");
  const alternatives = [
    "Clear Amulet",
    "Safety Goggles",
    "Covert Cloak",
    "Life Orb",
    "Leftovers",
    "Sitrus Berry",
  ];
  const item =
    sample && alternatives.find((candidate) => !usedItems.has(candidate));
  return sample && item
    ? {
        ...sample,
        item,
        notes: [...sample.notes, `Fallback Item Clause swap: ${item}.`],
      }
    : undefined;
}

function teammateEvidence(
  id: string,
  team: PokemonProfile[],
  records: Map<string, TeammateRecord>,
) {
  return mean(
    team.map((member) => {
      const record = records.get(`${member.speciesId}:${id}`);
      return record ? Math.min(2, record.lift) / 2 : 0;
    }),
  );
}

function defensiveScore(candidate: PokemonProfile, team: PokemonProfile[]) {
  if (!team.length) return 0.5;
  const teamWeaknesses = allTypes.filter((type) =>
    team.some((member) => typeMultiplier(type, member.types) > 1),
  );
  return mean(
    teamWeaknesses.map((type) =>
      typeMultiplier(type, candidate.types) < 1 ? 1 : 0,
    ),
  );
}

function offensiveScore(candidate: PokemonProfile, team: PokemonProfile[]) {
  const currentTypes = new Set(
    team.flatMap((member) => member.types.filter(Boolean)),
  );
  return (
    candidate.types.filter(Boolean).filter((type) => !currentTypes.has(type))
      .length / 2
  );
}

function roleScore(candidate: PokemonProfile, team: PokemonProfile[]) {
  const needs = [
    ["Physical attacker", "Bulky attacker"],
    ["Special attacker"],
    [
      "Tailwind setter",
      "Trick Room setter",
      "Icy Wind / Electroweb",
      "Speed-control support",
    ],
    [
      "Fake Out",
      "Redirection",
      "Follow Me",
      "Rage Powder",
      "Intimidate",
      "Status disruption",
    ],
    ["Primary win condition", "Setup sweeper", "Setup"],
  ] as TeamRole[][];
  return mean(
    needs.map((need) =>
      !hasRole(team, need) &&
      need.some((role) => candidate.roles.includes(role))
        ? 1
        : 0,
    ),
  );
}

function speedScore(candidate: PokemonProfile, team: PokemonProfile[]) {
  const after = [...team, candidate];
  return hasRole(after, [
    "Tailwind setter",
    "Trick Room setter",
    "Icy Wind / Electroweb",
    "Speed-control support",
  ])
    ? 1
    : after.length < 4
      ? 0.4
      : 0;
}

function metaScore(candidate: PokemonProfile, threats: PokemonProfile[]) {
  if (!threats.length) return 0.5;
  return mean(
    threats.map((threat) =>
      profileTypes(candidate).some(
        (type) => typeMultiplier(type, threat.types) > 1,
      ) ||
      profileTypes(threat).some(
        (type) => typeMultiplier(type, candidate.types) < 1,
      )
        ? 1
        : 0,
    ),
  );
}

function setScore(set: CompetitiveSet | undefined) {
  if (!set) return 0;
  if (set.item.startsWith("Choice") && set.moves.includes("Protect")) return 0;
  return { high: 1, medium: 0.75, low: 0.45, sample: 0.2 }[set.confidence];
}

function setPreferenceScore(
  profile: PokemonProfile,
  set: CompetitiveSet | undefined,
  preferences: Preferences,
) {
  if (!set) return 0;
  const roles = new Set(set.roles);
  const moves = new Set(
    set.moves.map((move) => move.toLowerCase().replace(/[^a-z0-9]+/g, "")),
  );
  const hasProtect = moves.has("protect") || moves.has("detect");
  const isAttacker = [
    "Physical attacker",
    "Special attacker",
    "Mixed attacker",
    "Setup sweeper",
    "Choice-item attacker",
  ].some((role) => roles.has(role as TeamRole));
  const isSupport = [
    "Fake Out",
    "Redirection",
    "Intimidate",
    "Status disruption",
    "Pivoting",
    "Screens",
    "Wide Guard",
  ].some((role) => roles.has(role as TeamRole));
  const playstyle =
    preferences.playstyle === "No preference"
      ? 0.65
      : set.styleTags.includes(preferences.playstyle)
        ? 1
        : preferences.playstyle === "Balance"
          ? 0.6
          : 0.15;
  const speed =
    preferences.speedMode === "Automatic"
      ? 0.65
      : set.speedModes.includes(preferences.speedMode)
        ? 1
        : preferences.speedMode === "Fast" && profile.baseStats.spe >= 90
          ? 0.7
          : preferences.speedMode === "Trick Room" &&
              profile.baseStats.spe <= 60
            ? 0.65
            : preferences.speedMode === "Mixed" &&
                (set.speedModes.includes("Fast") ||
                  set.speedModes.includes("Trick Room"))
              ? 0.7
              : 0.1;
  const confidence = setScore(set);
  const risk =
    preferences.risk === "Consistent"
      ? confidence * 0.4 +
        (hasProtect ? 0.25 : 0) +
        (roles.has("Bulky attacker") || isSupport ? 0.25 : 0) +
        (roles.has("Choice-item attacker") ? 0 : 0.1)
      : preferences.risk === "Flexible"
        ? Math.min(1, roles.size / 5) * 0.35 +
          (hasProtect ? 0.2 : 0) +
          (isSupport ? 0.3 : 0) +
          (set.styleTags.includes("Balance") ? 0.15 : 0)
        : (isAttacker ? 0.4 : 0) +
          (roles.has("Setup sweeper") || roles.has("Choice-item attacker")
            ? 0.3
            : 0) +
          (roles.has("Fast attacker") ? 0.2 : 0) +
          (hasProtect ? 0 : 0.1);
  return mean([playstyle, speed, Math.min(1, risk)]);
}

function candidateScore(
  candidate: PokemonProfile,
  team: PokemonProfile[],
  set: CompetitiveSet | undefined,
  records: Map<string, TeammateRecord>,
  threats: PokemonProfile[],
  mode: RecommendationMode,
  anchor: string,
  preferences: Preferences,
): CandidateScore {
  const effectiveCandidate = set
    ? { ...candidate, roles: set.roles }
    : candidate;
  const synergy = teammateEvidence(candidate.speciesId, team, records);
  const role = roleScore(effectiveCandidate, team);
  const defensive = defensiveScore(candidate, team);
  const offensive = offensiveScore(candidate, team);
  const meta = metaScore(candidate, threats);
  const speed = speedScore(effectiveCandidate, team);
  const confidence = setScore(set);
  const preferenceFit = setPreferenceScore(candidate, set, preferences);
  const popularity = 0; // Lift is used above; raw global usage cannot independently win a recommendation.
  const anchorBoost =
    mode === "favorite-focused" &&
    team.some((member) => member.speciesId === anchor)
      ? synergy * 0.18
      : 0;
  const tournamentBoost = mode === "tournament-proven" ? confidence * 0.08 : 0;
  const finalScore =
    synergy * VGC_SCORE_WEIGHTS.teammateSynergy +
    role * VGC_SCORE_WEIGHTS.roleCoverage +
    meta * VGC_SCORE_WEIGHTS.metaCoverage +
    defensive * VGC_SCORE_WEIGHTS.defensiveSynergy +
    offensive * VGC_SCORE_WEIGHTS.offensiveCoverage +
    confidence * VGC_SCORE_WEIGHTS.setConfidence +
    speed * VGC_SCORE_WEIGHTS.speedControl +
    preferenceFit * VGC_SCORE_WEIGHTS.preferenceFit +
    anchorBoost +
    tournamentBoost -
    popularity;
  return {
    pokemon: candidate.speciesId,
    scores: {
      teammateSynergy: synergy,
      roleCoverage: role,
      defensiveSynergy: defensive,
      offensiveCoverage: offensive,
      metaCoverage: meta,
      setConfidence: confidence,
      speedControl: speed,
      preferenceFit,
      globalPopularityPenalty: -popularity,
    },
    finalScore,
  };
}

function evaluateTeam(
  team: TeamSlot[],
  profiles: PokemonProfile[],
  candidateScores: CandidateScore[],
  preferences: Preferences,
) {
  const members = team
    .map((slot) =>
      profiles.find((profile) => profile.speciesId === slot.speciesId),
    )
    .filter(Boolean) as PokemonProfile[];
  const score = mean(candidateScores.map((candidate) => candidate.finalScore));
  const weakTypes = allTypes.filter(
    (type) =>
      members.filter((member) => typeMultiplier(type, member.types) > 1)
        .length >= 3,
  );
  const sharedWeaknessPenalty =
    weakTypes.length * VGC_SCORE_WEIGHTS.sharedWeaknessPenalty;
  const speedPenalty = team.some((slot) =>
    slot.set.roles.some((role) =>
      [
        "Tailwind setter",
        "Trick Room setter",
        "Icy Wind / Electroweb",
        "Speed-control support",
      ].includes(role),
    ),
  )
    ? 0
    : 0.3;
  const supportPenalty = team.some((slot) =>
    slot.set.roles.some((role) =>
      [
        "Fake Out",
        "Redirection",
        "Intimidate",
        "Status disruption",
        "Screens",
        "Wide Guard",
      ].includes(role),
    ),
  )
    ? 0
    : 0.15;
  const normalizedMoves = team.flatMap((slot) =>
    slot.set.moves.map((move) => move.toLowerCase().replace(/[^a-z0-9]+/g, "")),
  );
  const normalizedAbilities = new Set(
    team.map((slot) =>
      slot.set.ability.toLowerCase().replace(/[^a-z0-9]+/g, ""),
    ),
  );
  const needsSun = normalizedMoves.some((move) =>
    ["solarbeam", "solarblade"].includes(move),
  );
  const hasSun = normalizedAbilities.has("drought");
  const unsupportedStrategyPenalty =
    needsSun && !hasSun ? VGC_SCORE_WEIGHTS.unsupportedStrategyPenalty : 0;
  const weatherSetterByAbility: Record<string, string> = {
    drought: "sun",
    drizzle: "rain",
    sandstream: "sand",
    snowwarning: "snow",
  };
  const weatherAbuserByAbility: Record<string, string> = {
    chlorophyll: "sun",
    solarpower: "sun",
    protosynthesis: "sun",
    swiftswim: "rain",
    raindish: "rain",
    hydration: "rain",
    sandrush: "sand",
    sandforce: "sand",
    sandveil: "sand",
    slushrush: "snow",
    icebody: "snow",
    snowcloak: "snow",
  };
  const weatherSetters = new Set(
    [...normalizedAbilities]
      .map((ability) => weatherSetterByAbility[ability])
      .filter(Boolean),
  );
  const weatherAbusers = new Set(
    [...normalizedAbilities]
      .map((ability) => weatherAbuserByAbility[ability])
      .filter(Boolean),
  );
  const hasMatchedWeather = [...weatherAbusers].some((weather) =>
    weatherSetters.has(weather),
  );
  const conflictingWeatherPenalty = weatherSetters.size > 1 ? 0.16 : 0;
  const teamRoles = team.flatMap((slot) => slot.set.roles);
  const roleCount = (roles: TeamRole[]) =>
    team.filter((slot) => slot.set.roles.some((role) => roles.includes(role)))
      .length;
  let preferencePenalty = 0;
  if (team.length === 6) {
    if (preferences.playstyle === "Weather" && !hasMatchedWeather)
      preferencePenalty += 0.45;
    if (weatherAbusers.size && !hasMatchedWeather)
      preferencePenalty += VGC_SCORE_WEIGHTS.unsupportedStrategyPenalty;
    if (
      preferences.playstyle === "Trick Room" &&
      !teamRoles.includes("Trick Room setter")
    )
      preferencePenalty += 0.4;
    if (
      preferences.playstyle === "Hyper offense" &&
      roleCount([
        "Physical attacker",
        "Special attacker",
        "Mixed attacker",
        "Setup sweeper",
        "Choice-item attacker",
      ]) < 5
    )
      preferencePenalty += 0.2;
    if (
      preferences.playstyle === "Bulky offense" &&
      roleCount(["Bulky attacker", "Recovery support", "Defensive switch"]) < 3
    )
      preferencePenalty += 0.2;
    if (
      preferences.speedMode === "Trick Room" &&
      !teamRoles.includes("Trick Room setter")
    )
      preferencePenalty += 0.35;
    if (
      preferences.speedMode === "Fast" &&
      roleCount(["Fast attacker", "Tailwind setter", "Icy Wind / Electroweb"]) <
        3
    )
      preferencePenalty += 0.25;
    if (
      preferences.risk === "Consistent" &&
      team.filter((slot) =>
        slot.set.moves.some((move) => ["protect", "detect"].includes(move)),
      ).length < 4
    )
      preferencePenalty += 0.16;
    if (
      preferences.risk === "Aggressive" &&
      roleCount([
        "Physical attacker",
        "Special attacker",
        "Mixed attacker",
        "Setup sweeper",
        "Choice-item attacker",
      ]) < 5
    )
      preferencePenalty += 0.15;
  }
  return (
    score -
    sharedWeaknessPenalty -
    speedPenalty -
    supportPenalty -
    unsupportedStrategyPenalty -
    conflictingWeatherPenalty -
    preferencePenalty
  );
}

type Beam = { team: TeamSlot[]; scores: CandidateScore[]; value: number };

export function generateVgcTeam(
  request: GeneratorRequest,
  snapshot: CompetitiveSnapshot,
): GeneratedVgcTeam {
  const mode = request.mode ?? "balanced";
  const preferences: Preferences = {
    ...defaultPreferences,
    ...request.preferences,
  };
  const dataset = selectPreferredDataset(snapshot, request.format);
  if (!dataset)
    throw new Error(`No imported dataset is available for ${request.format}.`);
  const anchorId = request.pokemon.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const anchor = snapshot.profiles.find(
    (profile) => profile.speciesId === anchorId,
  );
  if (!anchor)
    throw new Error(
      `${request.pokemon} has no competitive profile in the selected dataset.`,
    );
  if (!isLegal(anchor, dataset.format))
    throw new Error(
      `${anchor.displayName} is not legal in ${dataset.format.name}.`,
    );
  const anchorSet = bestSet(anchor, snapshot.sets, new Set(), preferences);
  if (!anchorSet)
    throw new Error(
      `${anchor.displayName} has no coherent legal set in the selected dataset.`,
    );
  const eligible = snapshot.profiles.filter((profile) =>
    isLegal(profile, dataset.format),
  );
  const threatIds = snapshot.metaThreats
    .slice(0, 12)
    .map((threat) => threat.speciesId);
  const threats = eligible.filter((profile) =>
    threatIds.includes(profile.speciesId),
  );
  const profileBySpecies = new Map(
    eligible.map((profile) => [profile.speciesId, profile]),
  );
  const setsByProfile = new Map(
    eligible.map((profile) => [
      profile.speciesId,
      snapshot.sets.filter(
        (set) =>
          set.speciesId === profile.speciesId ||
          set.id.startsWith(`${profile.speciesId}-`),
      ),
    ]),
  );
  const chooseSet = (profile: PokemonProfile, usedItems: Set<string>) =>
    bestSet(
      profile,
      setsByProfile.get(profile.speciesId) ?? [],
      usedItems,
      preferences,
    );
  const teammateIndex = new Map(
    snapshot.teammates.map((record) => [
      `${record.speciesId}:${record.teammateId}`,
      record,
    ]),
  );
  const initial: TeamSlot = {
    speciesId: anchor.speciesId,
    set: anchorSet,
    origin: "selected",
    locked: true,
  };
  let beams: Beam[] = [{ team: [initial], scores: [], value: 0 }];
  const beamWidth = 24;
  const candidateLimit = 30;
  while (beams[0] && beams[0].team.length < 6) {
    const expanded: Beam[] = [];
    for (const beam of beams) {
      const current = beam.team
        .map((slot) => {
          const profile = profileBySpecies.get(slot.speciesId);
          return profile ? { ...profile, roles: slot.set.roles } : undefined;
        })
        .filter(Boolean) as PokemonProfile[];
      const usedItems = new Set(beam.team.map((slot) => slot.set.item));
      const candidates = eligible
        .filter(
          (profile) =>
            !beam.team.some((slot) => slot.speciesId === profile.speciesId),
        )
        .map((profile) => {
          const set = chooseSet(profile, usedItems);
          return {
            profile,
            set,
            score: candidateScore(
              profile,
              current,
              set,
              teammateIndex,
              threats,
              mode,
              anchorId,
              preferences,
            ),
          };
        })
        .filter(
          (
            candidate,
          ): candidate is typeof candidate & { set: CompetitiveSet } =>
            Boolean(candidate.set),
        )
        .sort(
          (a, b) =>
            b.score.finalScore - a.score.finalScore ||
            a.profile.dexNumber - b.profile.dexNumber,
        )
        .slice(0, candidateLimit);
      for (const candidate of candidates) {
        const team = [
          ...beam.team,
          {
            speciesId: candidate.profile.speciesId,
            set: candidate.set,
            origin: "generated" as const,
            locked: false,
          },
        ];
        expanded.push({
          team,
          scores: [...beam.scores, candidate.score],
          value: evaluateTeam(
            team,
            eligible,
            [...beam.scores, candidate.score],
            preferences,
          ),
        });
      }
    }
    beams = expanded
      .sort(
        (a, b) =>
          b.value - a.value ||
          a.team
            .map((slot) => slot.speciesId)
            .join(",")
            .localeCompare(b.team.map((slot) => slot.speciesId).join(",")),
      )
      .slice(0, beamWidth);
    if (!beams.length)
      throw new Error(
        "No legal candidate team can be assembled from this dataset.",
      );
  }
  let validated:
    | {
        candidate: Beam;
        structural: ReturnType<typeof validateTeam>;
        showdown: ReturnType<typeof validateWithShowdown>;
      }
    | undefined;
  for (const candidate of beams) {
    const structural = validateTeam(candidate.team, dataset.format, eligible);
    if (structural.some((issue) => issue.severity === "error")) continue;
    const showdown =
      dataset.status === "ready" && dataset.format.showdownFormatId
        ? validateWithShowdown(candidate.team, dataset.format.showdownFormatId)
        : null;
    if (!showdown?.length) {
      validated = { candidate, structural, showdown };
      break;
    }
  }
  if (!validated) {
    const first = beams[0];
    const structural = first
      ? validateTeam(first.team, dataset.format, eligible)
          .filter((issue) => issue.severity === "error")
          .map((issue) => issue.message)
      : [];
    const showdown =
      first && dataset.format.showdownFormatId
        ? (validateWithShowdown(first.team, dataset.format.showdownFormatId) ??
          [])
        : [];
    throw new Error(
      `No candidate passed both structural and Pokémon Showdown format validation. ${[...structural, ...showdown].slice(0, 6).join(" ")}`,
    );
  }
  const winner = validated.candidate;
  const validation = validated.structural;
  const realData = dataset.status === "ready" && dataset.sampleSize > 0;
  const anchorEvidence =
    snapshot.species.find((entry) => entry.speciesId === anchorId)?.usage
      .rawCount ?? 0;
  const anchorReliability = realData
    ? Math.max(0.35, Math.min(1, Math.log10(anchorEvidence + 1) / 4))
    : 1;
  const confidenceScore = Math.round(
    Math.min(
      90,
      ((realData ? 35 : 15) +
        Math.min(20, Math.log10(Math.max(dataset.sampleSize, 1)) * 6) +
        mean(winner.scores.map((score) => score.scores.teammateSynergy)) * 20 +
        mean(winner.scores.map((score) => score.scores.setConfidence)) * 25) *
        anchorReliability,
    ),
  );
  const label =
    confidenceScore >= 75
      ? "High confidence"
      : confidenceScore >= 50
        ? "Moderate confidence"
        : realData
          ? "Experimental"
          : "Limited data";
  const members = winner.team
    .map((slot) => profileBySpecies.get(slot.speciesId))
    .filter(Boolean) as PokemonProfile[];
  const speed = winner.team.some((slot) =>
    slot.set.roles.some((role) =>
      [
        "Tailwind setter",
        "Trick Room setter",
        "Icy Wind / Electroweb",
        "Speed-control support",
      ].includes(role),
    ),
  );
  const weakness = allTypes.find(
    (type) =>
      members.filter((member) => typeMultiplier(type, member.types) > 1)
        .length >= 3,
  );
  const anchorPartners = winner.team
    .slice(1, 3)
    .map(
      (slot) =>
        eligible.find((profile) => profile.speciesId === slot.speciesId)
          ?.displayName,
    )
    .filter(Boolean)
    .join(" + ");
  const team = winner.team.map((slot) => {
    const profile = members.find(
      (member) => member.speciesId === slot.speciesId,
    );
    const score = winner.scores.find(
      (candidate) => candidate.pokemon === slot.speciesId,
    );
    const selected = slot.speciesId === anchorId;
    const reason = selected
      ? "Your selected favorite is the team anchor; every teammate is scored for its ability to support this slot."
      : score && score.scores.preferenceFit >= 0.75
        ? `Selected because its set strongly fits ${preferences.playstyle.toLowerCase()}, ${preferences.speedMode.toLowerCase()} speed, and ${preferences.risk.toLowerCase()} risk settings.`
        : score && score.scores.teammateSynergy >= score.scores.roleCoverage
          ? "Selected for unusually strong conditional teammate evidence with the current core, after sample smoothing."
          : "Selected to fill a missing team role while maintaining matchup and Item Clause coverage.";
    return {
      ...slot,
      isSelected: selected,
      profile: { ...(profile ?? anchor), roles: slot.set.roles },
      roles: slot.set.roles,
      primaryRole: slot.set.roles[0],
      reason,
      recommendationReason: reason,
    };
  });
  return {
    selectedPokemon: anchor.displayName,
    anchorPokemonId: anchor.speciesId,
    format: dataset.format.id,
    generatorVersion: GENERATOR_VERSION,
    score: mean(winner.scores.map((candidate) => candidate.finalScore)),
    dataSource: {
      datasetId: dataset.id,
      source: dataset.source,
      month: dataset.month,
      ratingCutoff: dataset.ratingCutoff,
      sampleSize: dataset.sampleSize,
      label:
        dataset.source === "fallback"
          ? "Offline fallback — not current usage"
          : "Smogon chaos usage",
    },
    confidence: { score: confidenceScore, label },
    archetype: `${preferences.playstyle === "No preference" ? "Balanced" : preferences.playstyle} · ${preferences.speedMode === "Automatic" ? (speed ? "speed control" : "adaptive speed") : preferences.speedMode} · ${preferences.risk}`,
    mode,
    preferences,
    team,
    commonLeads: anchorPartners
      ? [
          {
            pair: `${anchor.displayName} + ${anchorPartners.split(" + ")[0]}`,
            purpose:
              "Lead built from the anchor's highest-scoring available partner evidence.",
          },
        ]
      : [],
    // The imported chaos source contains team-level partners, not game-level
    // lead/bring selections, so Forge must not label a fabricated four as common.
    commonBringFours: [],
    strengths: [
      "Uses lift-based teammate evidence instead of raw popularity.",
      speed
        ? "Includes a speed-control plan."
        : "Keeps a flexible speed plan; no observed speed-control role is available.",
      `Optimized for ${preferences.playstyle.toLowerCase()}, ${preferences.speedMode.toLowerCase()} speed, and ${preferences.risk.toLowerCase()} risk preferences.`,
    ],
    weaknesses: weakness
      ? [`${weakness} pressure is shared across three or more members.`]
      : [],
    difficultMatchups: threats
      .slice(0, 3)
      .filter(
        (threat) =>
          !members.some((member) =>
            profileTypes(member).some(
              (type) => typeMultiplier(type, threat.types) > 1,
            ),
          ),
      )
      .map((threat) => threat.displayName),
    debug: {
      candidates: winner.scores,
      validation: validation.map((issue) => issue.message),
    },
  };
}
