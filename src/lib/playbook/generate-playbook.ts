import { typeMultiplier } from "@/lib/pokemon/type-chart";
import { Dex } from "@pkmn/dex";
import {
  PokemonProfile,
  PokemonType,
  Preferences,
  TeamAnalysis,
  TeamPlaybook,
  TeamRole,
  TeamSlot,
  VgcFormat,
} from "@/types/domain";

type PlaybookEvidence = {
  month?: string;
  ratingCutoff?: number;
  sampleSize?: number;
  label?: string;
};

const offenseRoles: TeamRole[] = [
  "Physical attacker",
  "Special attacker",
  "Mixed attacker",
  "Fast attacker",
  "Bulky attacker",
  "Setup sweeper",
  "Choice-item attacker",
  "Offensive pressure",
  "Primary win condition",
  "Secondary win condition",
];
const speedRoles: TeamRole[] = [
  "Tailwind setter",
  "Trick Room setter",
  "Icy Wind / Electroweb",
  "Speed-control support",
];
const supportRoles: TeamRole[] = [
  "Fake Out",
  "Redirection",
  "Follow Me",
  "Rage Powder",
  "Intimidate",
  "Pivoting",
  "Status disruption",
  "Helping Hand",
  "Damage reduction",
];
const setupRoles: TeamRole[] = ["Setup", "Setup sweeper"];

const hasAny = (roles: TeamRole[], expected: TeamRole[]) =>
  expected.some((role) => roles.includes(role));
const moveId = (move: string) => move.toLowerCase().replace(/[^a-z0-9]+/g, "");
const dex = Dex.forGen(9);
const battleName = (value: string, kind: "move" | "item" | "ability") => {
  const entry =
    kind === "move"
      ? dex.moves.get(value)
      : kind === "item"
        ? dex.items.get(value)
        : dex.abilities.get(value);
  if (entry.exists) return entry.name;
  return value
    .replaceAll("-", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
};

function roleLabel(roles: TeamRole[]) {
  const priority = [
    "Primary win condition",
    "Secondary win condition",
    "Setup sweeper",
    "Tailwind setter",
    "Trick Room setter",
    "Speed-control support",
    "Redirection",
    "Fake Out",
    "Intimidate",
    "Physical attacker",
    "Special attacker",
    "Mixed attacker",
    "Bulky attacker",
  ] as TeamRole[];
  return (
    priority.find((role) => roles.includes(role)) ?? roles[0] ?? "Flexible role"
  );
}

function memberJob(name: string, roles: TeamRole[], moves: string[]) {
  const primary = roleLabel(roles).toLowerCase();
  const protect = moves.some((move) =>
    ["protect", "detect"].includes(moveId(move)),
  );
  const closing = hasAny(roles, [
    "Primary win condition",
    "Secondary win condition",
    "Setup sweeper",
  ]);
  if (closing)
    return `${name} is a ${primary}; preserve its HP and positioning until its checks have been softened.`;
  if (hasAny(roles, speedRoles))
    return `${name} establishes or reverses turn order, then supports the team once speed control is secure.`;
  if (hasAny(roles, supportRoles))
    return `${name} creates safer turns through ${primary}${protect ? " and can use Protect to manage targeting" : ""}.`;
  return `${name} supplies ${primary} and should pressure targets its moves can hit safely.`;
}

type Member = TeamPlaybook["members"][number] & { profile: PokemonProfile };

function leadScore(a: Member, b: Member) {
  let score = 0;
  const reasons: string[] = [];
  const aSpeed = hasAny(a.roles, speedRoles);
  const bSpeed = hasAny(b.roles, speedRoles);
  const aOffense = hasAny(a.roles, offenseRoles);
  const bOffense = hasAny(b.roles, offenseRoles);
  const aSupport = hasAny(a.roles, supportRoles);
  const bSupport = hasAny(b.roles, supportRoles);
  const aSetup = hasAny(a.roles, setupRoles);
  const bSetup = hasAny(b.roles, setupRoles);
  const weather =
    (a.roles.includes("Weather setter") &&
      b.roles.includes("Weather abuser")) ||
    (b.roles.includes("Weather setter") && a.roles.includes("Weather abuser"));
  if ((aSpeed && bOffense) || (bSpeed && aOffense)) {
    score += 5;
    reasons.push("speed control beside immediate pressure");
  }
  if (
    (aSupport && (bOffense || bSetup)) ||
    (bSupport && (aOffense || aSetup))
  ) {
    score += 4;
    reasons.push("support beside a damage or setup threat");
  }
  if (weather) {
    score += 6;
    reasons.push("a direct weather activation pair");
  }
  if (aOffense && bOffense) {
    score += 2;
    reasons.push("two-slot offensive pressure");
  }
  if (a.roles.includes("Fake Out") || b.roles.includes("Fake Out")) score += 2;
  if (a.roles.includes("Redirection") || b.roles.includes("Redirection"))
    score += 2;
  if (a.profile.types.some((type) => b.profile.types.includes(type)))
    score -= 0.5;
  return { score, reasons };
}

function suggestedLeads(members: Member[]): TeamPlaybook["suggestedLeads"] {
  const pairs = members.flatMap((a, aIndex) =>
    members.slice(aIndex + 1).map((b) => ({ a, b, ...leadScore(a, b) })),
  );
  return pairs
    .sort(
      (left, right) =>
        right.score - left.score ||
        `${left.a.name}${left.b.name}`.localeCompare(
          `${right.a.name}${right.b.name}`,
        ),
    )
    .slice(0, 3)
    .map(({ a, b, reasons }, index) => {
      const speed = hasAny([...a.roles, ...b.roles], speedRoles);
      const support = hasAny([...a.roles, ...b.roles], supportRoles);
      return {
        names: [a.name, b.name],
        title:
          index === 0
            ? "Default flexible lead"
            : `Alternative lead ${index + 1}`,
        purpose: `A suggested pairing built from ${reasons.slice(0, 2).join(" and ") || "complementary roles"}.`,
        useWhen: speed
          ? "Use when controlling turn order creates a safe opening."
          : support
            ? "Use when your main attacker needs a protected first turn."
            : "Use when immediate damage is more valuable than setup.",
        caution:
          "This is derived from the exact sets and roles, not observed lead-frequency data; confirm it against the opposing team sheet.",
      } as TeamPlaybook["suggestedLeads"][number];
    });
}

function matchupPlans(members: Member[]): TeamPlaybook["matchups"] {
  const allMoves = members.flatMap((member) =>
    member.moves.map((move) => ({
      member: member.name,
      move,
      id: moveId(move),
    })),
  );
  const toolsFor = (ids: string[]) =>
    allMoves
      .filter((entry) => ids.includes(entry.id))
      .map((entry) => `${entry.member}: ${entry.move}`);
  const speedTools = toolsFor([
    "tailwind",
    "trickroom",
    "icywind",
    "electroweb",
  ]);
  const denyTools = toolsFor([
    "fakeout",
    "taunt",
    "imprison",
    "encore",
    "disable",
  ]);
  const resetTools = toolsFor(["haze", "clearsmog", "taunt", "encore"]);
  const guardTools = toolsFor(["wideguard", "quickguard", "protect", "detect"]);
  const weatherTools = members
    .filter((member) => member.roles.includes("Weather setter"))
    .map((member) => `${member.name}: weather control`);
  return [
    {
      title: "Fast offense",
      plan: speedTools.length
        ? "Establish your speed mode before committing the primary attacker, then trade damage only while your turn-order advantage is active."
        : "Use Protect, priority, and defensive switching to absorb the first wave, then attack after the opposing speed advantage expires.",
      tools: [...speedTools, ...guardTools].slice(0, 5),
    },
    {
      title: "Trick Room",
      plan: denyTools.length
        ? "Pressure the setter with disruption before Trick Room resolves. If it goes up, protect key attackers and use your slower or bulkier members until normal order returns."
        : "Do not spend both slots on low-value attacks into the setter. Preserve bulk, use Protect, and count the active Trick Room turns before recommitting speed-reliant attackers.",
      tools: [
        ...denyTools,
        ...speedTools.filter((tool) => tool.includes("Trick Room")),
        ...guardTools,
      ].slice(0, 5),
    },
    {
      title: "Weather teams",
      plan: weatherTools.length
        ? "Preserve your setter so you can contest weather more than once. Avoid exposing the abuser before you can establish the preferred weather safely."
        : "Identify the opposing setter and abuser during Team Preview. Pressure the setter, stall limited weather turns with Protect, and keep resistances healthy for the abuser.",
      tools: [...weatherTools, ...guardTools].slice(0, 5),
    },
    {
      title: "Setup and spread pressure",
      plan: resetTools.length
        ? "Keep the reset or denial user healthy and avoid giving the setup threat two passive turns. Use guard moves only when they protect a concrete counterattack."
        : "Apply damage before boosts accumulate, preserve priority for cleanup, and use Protect or positioning to avoid losing both active slots to one spread turn.",
      tools: [...resetTools, ...guardTools].slice(0, 5),
    },
  ];
}

export function buildTeamPlaybook({
  slots,
  preferences,
  catalog,
  analysis,
  format,
  evidence,
}: {
  slots: TeamSlot[];
  preferences: Preferences;
  catalog: PokemonProfile[];
  analysis: TeamAnalysis;
  format: VgcFormat;
  evidence?: PlaybookEvidence;
}): TeamPlaybook {
  if (slots.length !== 6) throw new Error("A playbook requires six Pokemon.");
  const profileMap = new Map(
    catalog.map((profile) => [profile.speciesId, profile]),
  );
  const members = slots.map((slot) => {
    const profile = profileMap.get(slot.speciesId);
    if (!profile) throw new Error(`Missing profile for ${slot.speciesId}.`);
    const roles = slot.set.roles.length ? slot.set.roles : profile.roles;
    return {
      speciesId: slot.speciesId,
      name: profile.displayName,
      item: battleName(slot.set.item, "item"),
      ability: battleName(slot.set.ability, "ability"),
      moves: slot.set.moves.map((move) => battleName(move, "move")),
      roles,
      job: memberJob(profile.displayName, roles, slot.set.moves),
      profile,
    } satisfies Member;
  });
  const finishers = members
    .filter((member) =>
      hasAny(member.roles, [
        "Primary win condition",
        "Secondary win condition",
        "Setup sweeper",
      ]),
    )
    .concat(members.filter((member) => hasAny(member.roles, offenseRoles)))
    .filter(
      (member, index, all) =>
        all.findIndex((entry) => entry.speciesId === member.speciesId) ===
        index,
    )
    .slice(0, 2)
    .map((member) => `${member.name}: ${roleLabel(member.roles)}`);
  const safeSwitches = (type: PokemonType) =>
    members
      .filter((member) => typeMultiplier(type, member.profile.types) < 1)
      .map((member) => member.name);
  const pressureMap = analysis.weaknesses.slice(0, 6).map((weakness) => ({
    type: weakness.type,
    weakNames: members
      .filter(
        (member) => typeMultiplier(weakness.type, member.profile.types) > 1,
      )
      .map((member) => member.name),
    safeSwitches: safeSwitches(weakness.type),
    severity: weakness.severity,
  }));
  const style =
    preferences.playstyle === "No preference"
      ? "Balanced"
      : preferences.playstyle;
  const speedPlan = analysis.speedControl.length
    ? `Primary speed tools: ${analysis.speedControl.join(", ")}.`
    : "No dedicated speed-control role was detected; manage turn order through priority, Protect, and positioning.";
  const observedDetail = evidence?.sampleSize
    ? `${evidence.label ?? "Competitive usage"}: ${evidence.sampleSize.toLocaleString()} battles${evidence.month ? ` from ${evidence.month}` : ""}${evidence.ratingCutoff ? ` at the ${evidence.ratingCutoff} cutoff` : ""}.`
    : "No battle-level lead or bring-four observations are available for this guide.";
  return {
    title: "Team Playbook",
    subtitle: `${style} / ${preferences.speedMode} speed / ${preferences.risk} risk`,
    formatName: format.name,
    identity: {
      archetype: style,
      summary: analysis.summary,
      winConditions: finishers.length
        ? finishers
        : [
            "Create a favorable board, then preserve the healthiest attacker to close.",
          ],
      speedPlan,
      riskPlan:
        preferences.risk === "Aggressive"
          ? "Convert speed or support advantages into early knockouts, but avoid sacrificing both active Pokemon in one turn."
          : preferences.risk === "Flexible"
            ? "Switch between pressure and positioning as the opposing four become clear."
            : "Prioritize repeatable lines, protected turns, and preserving the primary win condition.",
    },
    members: members.map(({ profile: _profile, ...member }) => member),
    suggestedLeads: suggestedLeads(members),
    matchups: matchupPlans(members),
    pressureMap,
    previewChecklist: [
      "Identify the opponent's likely speed-control and disruption users.",
      "Choose a lead that advances your plan without exposing both attackers to the same answer.",
      "Select a safe switch for the strongest shared attacking-type pressure.",
      "Keep at least one endgame path: a healthy finisher, priority user, or protected speed mode.",
      "In best-of-three, update the plan from revealed moves and damage - not assumptions.",
    ],
    provenance: [
      {
        kind: "verified",
        label: "Rules and legality",
        detail: `${format.rulesetLabel}. The exact six sets are validated against the configured Pokemon Showdown format.`,
      },
      {
        kind: "observed",
        label: "Competitive evidence",
        detail: observedDetail,
      },
      {
        kind: "derived",
        label: "Strategy guidance",
        detail:
          "Leads, matchup plans, and pivots are deterministic recommendations derived from this team's exact moves, roles, typing, and preferences. They are not claims of observed lead frequency or guaranteed outcomes.",
      },
    ],
    disclaimer:
      "Practice and preparation guide. Printed or prewritten aids may not be used in the official tournament play area. Recheck the current event rules before competing.",
  };
}
