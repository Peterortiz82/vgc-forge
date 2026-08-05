import { CompetitiveSnapshot } from "@/lib/competitive/models";
import { DamageArena, damageEntity, sideCapacity } from "@/lib/damage/oracle";
import { computeStats, effectiveSpeed } from "@/lib/pokemon/stats";
import { PokemonProfile, TeamRole } from "@/types/domain";
import type { BattleMember } from "./types";

/**
 * The team-preview drill: given both sixes, which four do you bring and who leads?
 *
 * This is the roadmap's "matchup drill", built as the on-ramp to a battle rather
 * than a separate feature — you answer, get graded, and then play the game you
 * just committed to.
 *
 * **What it will not claim.** Smogon chaos publishes team-level usage, not
 * game-level bring-four or lead frequencies. That is why the generator hard-codes
 * `commonBringFours: []`, and this module holds the same line: every judgement
 * here is labelled `derived` (computed from the actual sets in front of you) or
 * `observed` (encounter evidence that really is in the dataset, namely Smogon's
 * checks-and-counters). Nothing is presented as an observed bring rate.
 */

export type EvidenceKind = "derived" | "observed";

export type DrillFinding = {
  label: string;
  detail: string;
  /** Positive credit, a warning, or neutral context. */
  verdict: "good" | "warning" | "neutral";
  evidence: EvidenceKind;
  /** Contribution to the score, so the total is always explainable. */
  points: number;
};

export type DrillScore = {
  /** 0-100. */
  score: number;
  maxScore: number;
  findings: DrillFinding[];
  /** The single most useful sentence about this answer. */
  headline: string;
  caveat: string;
};

export const DRILL_CAVEAT =
  "Graded from the exact sets on both sides, using the Champions simulator for damage. Smogon publishes team-level usage rather than game-level bring or lead choices, so this is reasoning about your matchup — not a claim about what players actually bring.";

/** A full damage matrix between two teams, both directions. */
export type MatchupMatrix = {
  /** best[myId][theirId] = share of their health my best move removes, 0-1. */
  mine: Record<string, Record<string, number>>;
  /** theirs[theirId][myId] = share of my health their best move removes. */
  theirs: Record<string, Record<string, number>>;
  /** True where the attacker OHKOs the defender. */
  minesKo: Record<string, Record<string, boolean>>;
  theirsKo: Record<string, Record<string, boolean>>;
};

const chunk = <T>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size)
    out.push(items.slice(i, i + size));
  return out;
};

/**
 * Computes the full 6x6 damage matrix. Batched to the format's picked team size,
 * because a scratch battle cannot hold more per side than the format brings.
 */
export function buildMatchupMatrix(
  formatId: string,
  mine: BattleMember[],
  theirs: BattleMember[],
): MatchupMatrix {
  const matrix: MatchupMatrix = {
    mine: {},
    theirs: {},
    minesKo: {},
    theirsKo: {},
  };
  const capacity = sideCapacity(formatId).max;
  const record = (
    into: Record<string, Record<string, number>>,
    koInto: Record<string, Record<string, boolean>>,
    attacker: BattleMember,
    defender: BattleMember,
    share: number,
    kos: boolean,
  ) => {
    into[attacker.speciesId] ??= {};
    koInto[attacker.speciesId] ??= {};
    into[attacker.speciesId][defender.speciesId] = share;
    koInto[attacker.speciesId][defender.speciesId] = kos;
  };

  for (const attackers of chunk(mine, capacity))
    for (const defenders of chunk(theirs, capacity)) {
      let arena: DamageArena;
      try {
        arena = new DamageArena(
          formatId,
          attackers.map((m) =>
            damageEntity({ displayName: m.displayName }, m.set),
          ),
          defenders.map((m) =>
            damageEntity({ displayName: m.displayName }, m.set),
          ),
        );
      } catch {
        continue;
      }
      try {
        for (const [ai, attacker] of attackers.entries())
          for (const [di, defender] of defenders.entries()) {
            let best = 0;
            let kos = false;
            for (const move of attacker.set.moves) {
              const outcome = arena.damage(ai, di, move);
              if (!outcome) continue;
              const share = outcome.maxPercent / 100;
              if (share > best) best = share;
              if (!outcome.survivesOne) kos = true;
            }
            record(matrix.mine, matrix.minesKo, attacker, defender, best, kos);
          }
      } finally {
        arena.dispose();
      }
    }

  for (const attackers of chunk(theirs, capacity))
    for (const defenders of chunk(mine, capacity)) {
      let arena: DamageArena;
      try {
        arena = new DamageArena(
          formatId,
          attackers.map((m) =>
            damageEntity({ displayName: m.displayName }, m.set),
          ),
          defenders.map((m) =>
            damageEntity({ displayName: m.displayName }, m.set),
          ),
        );
      } catch {
        continue;
      }
      try {
        for (const [ai, attacker] of attackers.entries())
          for (const [di, defender] of defenders.entries()) {
            let best = 0;
            let kos = false;
            for (const move of attacker.set.moves) {
              const outcome = arena.damage(ai, di, move);
              if (!outcome) continue;
              const share = outcome.maxPercent / 100;
              if (share > best) best = share;
              if (!outcome.survivesOne) kos = true;
            }
            record(
              matrix.theirs,
              matrix.theirsKo,
              attacker,
              defender,
              best,
              kos,
            );
          }
      } finally {
        arena.dispose();
      }
    }

  return matrix;
}

const SPEED_CONTROL_ROLES: TeamRole[] = [
  "Tailwind setter",
  "Trick Room setter",
  "Icy Wind / Electroweb",
  "Speed-control support",
];

const hasRole = (profile: PokemonProfile | undefined, roles: TeamRole[]) =>
  !!profile && roles.some((role) => profile.roles.includes(role));

export type DrillContext = {
  formatId: string;
  snapshot: CompetitiveSnapshot;
  myTeam: BattleMember[];
  theirTeam: BattleMember[];
  matrix: MatchupMatrix;
};

/** Their most likely four, used as the yardstick your picks are measured against. */
function likelyOpposition(context: DrillContext): BattleMember[] {
  const usageOf = (speciesId: string) =>
    context.snapshot.species.find((entry) => entry.speciesId === speciesId)
      ?.usage.usage ?? 0;
  return [...context.theirTeam]
    .sort(
      (a, b) =>
        usageOf(b.speciesId) - usageOf(a.speciesId) ||
        a.speciesId.localeCompare(b.speciesId),
    )
    .slice(0, sideCapacity(context.formatId).max);
}

/**
 * Grades a bring-four.
 *
 * Five things are checked, each worth explicit points so the total is always
 * traceable to a reason: offensive answers to their likely four, how much of your
 * side is one-shot by theirs, speed control, support roles, and whether the
 * dataset's own checks-and-counters evidence agrees with your picks.
 */
export function scoreBringFour(
  context: DrillContext,
  picked: string[],
): DrillScore {
  const findings: DrillFinding[] = [];
  const profileById = new Map(
    context.snapshot.profiles.map((profile) => [profile.speciesId, profile]),
  );
  const size = sideCapacity(context.formatId).max;
  const mine = context.myTeam.filter((member) =>
    picked.includes(member.speciesId),
  );
  const opposition = likelyOpposition(context);

  if (mine.length !== size)
    return {
      score: 0,
      maxScore: 100,
      headline: `Pick exactly ${size}.`,
      findings: [],
      caveat: DRILL_CAVEAT,
    };

  // 1. Offensive answers: for each of their likely four, can anything you brought
  //    threaten it? A team that cannot break something loses to it by default.
  let answered = 0;
  const unanswered: string[] = [];
  for (const foe of opposition) {
    const best = Math.max(
      ...mine.map(
        (member) => context.matrix.mine[member.speciesId]?.[foe.speciesId] ?? 0,
      ),
    );
    if (best >= 0.75) answered += 1;
    else unanswered.push(foe.displayName);
  }
  const offensePoints = Math.round((answered / opposition.length) * 35);
  findings.push({
    label: `Threatens ${answered} of their likely ${opposition.length}`,
    detail: unanswered.length
      ? `No pick takes 75% or more off ${unanswered.join(", ")}. Something has to break them or the game stalls out.`
      : "Every likely bring has something on your side that threatens it.",
    verdict:
      unanswered.length === 0 ? "good" : answered ? "warning" : "warning",
    evidence: "derived",
    points: offensePoints,
  });

  // 2. Defensive exposure: how many of your picks are outright one-shot.
  const fragile = mine.filter((member) =>
    opposition.some(
      (foe) => context.matrix.theirsKo[foe.speciesId]?.[member.speciesId],
    ),
  );
  const defensePoints = Math.round(
    ((mine.length - fragile.length) / mine.length) * 25,
  );
  findings.push({
    label: fragile.length
      ? `${fragile.length} of your four can be one-shot`
      : "Nothing you brought is one-shot",
    detail: fragile.length
      ? `${fragile.map((m) => m.displayName).join(", ")} fall to a single hit from their likely bring. That is survivable if it is your win condition being protected, and fatal if it is your only answer to something.`
      : "Every pick survives at least one hit from anything they are likely to lead.",
    verdict:
      fragile.length > 1 ? "warning" : fragile.length ? "neutral" : "good",
    evidence: "derived",
    points: defensePoints,
  });

  // 3. Speed control, which decides more VGC games than raw power does.
  const speedOf = (member: BattleMember) => {
    const profile = profileById.get(member.speciesId);
    if (!profile) return 0;
    return computeStats(profile.baseStats, {
      nature: member.set.nature,
      evs: member.set.evs,
    }).spe;
  };
  const myFastest = Math.max(...mine.map(speedOf), 0);
  const theirFastest = Math.max(...opposition.map(speedOf), 0);
  const control = mine.filter((member) =>
    hasRole(profileById.get(member.speciesId), SPEED_CONTROL_ROLES),
  );
  const winsSpeed = myFastest >= theirFastest;
  const speedPoints = control.length ? 20 : winsSpeed ? 14 : 4;
  findings.push({
    label: control.length
      ? `Speed control: ${control.map((m) => m.displayName).join(", ")}`
      : winsSpeed
        ? "Naturally faster, no speed control"
        : "Slower with no speed control",
    detail: control.length
      ? `You can change the speed order rather than living with it. Their fastest reaches ${theirFastest}; yours reaches ${myFastest}.`
      : winsSpeed
        ? `Your fastest (${myFastest}) beats theirs (${theirFastest}) at +0, but a single Tailwind flips that.`
        : `Their fastest reaches ${theirFastest} against your ${myFastest}, and you brought nothing to change it. Expect to move second all game.`,
    verdict: control.length ? "good" : winsSpeed ? "neutral" : "warning",
    evidence: "derived",
    points: speedPoints,
  });

  // 4. Support roles that make a doubles game function at all.
  const support = {
    fakeOut: mine.some((m) =>
      hasRole(profileById.get(m.speciesId), ["Fake Out"]),
    ),
    redirection: mine.some((m) =>
      hasRole(profileById.get(m.speciesId), [
        "Redirection",
        "Follow Me",
        "Rage Powder",
      ]),
    ),
    intimidate: mine.some((m) =>
      hasRole(profileById.get(m.speciesId), ["Intimidate"]),
    ),
  };
  const supportCount = Object.values(support).filter(Boolean).length;
  findings.push({
    label: supportCount
      ? `${supportCount} support tool${supportCount === 1 ? "" : "s"} brought`
      : "No Fake Out, redirection or Intimidate",
    detail: supportCount
      ? `${[support.fakeOut && "Fake Out", support.redirection && "redirection", support.intimidate && "Intimidate"].filter(Boolean).join(", ")} — turn-one tempo that lets your win condition set up.`
      : "Nothing here buys a turn. Against an opening double-attack you have to trade rather than dictate.",
    verdict: supportCount >= 2 ? "good" : supportCount ? "neutral" : "warning",
    evidence: "derived",
    points: supportCount * 5,
  });

  // 5. Real evidence: Smogon's checks-and-counters for their likely bring. This is
  //    the one signal here that comes from observed ladder encounters.
  const counterHits: string[] = [];
  for (const foe of opposition) {
    const counters = context.snapshot.species.find(
      (entry) => entry.speciesId === foe.speciesId,
    )?.checksAndCounters;
    if (!counters?.length) continue;
    for (const member of mine) {
      const profile = profileById.get(member.speciesId);
      if (!profile) continue;
      const hit = counters.find(
        (counter) =>
          counter.name.toLowerCase() === profile.displayName.toLowerCase(),
      );
      if (hit && !counterHits.includes(profile.displayName))
        counterHits.push(profile.displayName);
    }
  }
  findings.push({
    label: counterHits.length
      ? `${counterHits.length} pick${counterHits.length === 1 ? "" : "s"} the ladder already beats them with`
      : "No ladder counter-evidence for these picks",
    detail: counterHits.length
      ? `${counterHits.join(", ")} appear in Smogon's checks-and-counters lists for their likely bring — measured from real encounters, not derived from these sets.`
      : "None of your picks show up as recorded checks for their likely bring. That is not a mark against them; the lists only cover common encounters.",
    verdict: counterHits.length ? "good" : "neutral",
    evidence: "observed",
    points: Math.min(15, counterHits.length * 5),
  });

  const score = Math.max(
    0,
    Math.min(
      100,
      findings.reduce((sum, finding) => sum + finding.points, 0),
    ),
  );
  const worst = findings
    .filter((finding) => finding.verdict === "warning")
    .sort((a, b) => a.points - b.points)[0];
  return {
    score,
    maxScore: 100,
    findings,
    headline:
      score >= 75
        ? "Strong bring. This four has answers and can dictate the speed order."
        : worst
          ? `Workable, but: ${worst.label.toLowerCase()}.`
          : "Reasonable bring with no standout problem.",
    caveat: DRILL_CAVEAT,
  };
}

/**
 * Grades a lead pair against the bring you already committed to.
 *
 * Scored on what a lead is actually for: threatening what they are likely to lead,
 * not dying to it, and having a tempo tool on the field turn one.
 */
export function scoreLeadPair(
  context: DrillContext,
  picked: string[],
  leads: [string, string],
): DrillScore {
  const profileById = new Map(
    context.snapshot.profiles.map((profile) => [profile.speciesId, profile]),
  );
  const findings: DrillFinding[] = [];
  const leadMembers = leads.flatMap((id) => {
    const member = context.myTeam.find((entry) => entry.speciesId === id);
    return member ? [member] : [];
  });
  if (leadMembers.length !== 2 || !leads.every((id) => picked.includes(id)))
    return {
      score: 0,
      maxScore: 100,
      headline: "Choose two leads from the four you brought.",
      findings: [],
      caveat: DRILL_CAVEAT,
    };

  const opposition = likelyOpposition(context).slice(0, 2);

  // Pressure: can your leads threaten what is most likely to be in front of them?
  let threats = 0;
  for (const foe of opposition)
    if (
      leadMembers.some(
        (member) =>
          (context.matrix.mine[member.speciesId]?.[foe.speciesId] ?? 0) >= 0.6,
      )
    )
      threats += 1;
  findings.push({
    label: `Pressures ${threats} of their two likeliest leads`,
    detail: threats
      ? "You can force a decision on turn one rather than reacting to theirs."
      : "Neither lead threatens what they are most likely to open with, so turn one is theirs to shape.",
    verdict: threats === 2 ? "good" : threats ? "neutral" : "warning",
    evidence: "derived",
    points: threats * 20,
  });

  // Survival: a lead that dies turn one hands over the tempo you were fighting for.
  const dying = leadMembers.filter((member) =>
    opposition.some(
      (foe) => context.matrix.theirsKo[foe.speciesId]?.[member.speciesId],
    ),
  );
  findings.push({
    label: dying.length
      ? `${dying.map((m) => m.displayName).join(" and ")} can be knocked out on turn one`
      : "Both leads survive their likely opening",
    detail: dying.length
      ? "Leading something that can be removed immediately is only right when you are baiting, and only if the rest of the bring can punish it."
      : "Neither lead is one-shot by their likely openers, so you get to use turn one.",
    verdict: dying.length ? "warning" : "good",
    evidence: "derived",
    points: dying.length ? 0 : 25,
  });

  // Turn-one tempo, which is the whole reason lead choice matters in doubles.
  const tempo = leadMembers.filter((member) =>
    hasRole(profileById.get(member.speciesId), [
      "Fake Out",
      "Redirection",
      "Follow Me",
      "Rage Powder",
      ...SPEED_CONTROL_ROLES,
    ]),
  );
  findings.push({
    label: tempo.length
      ? `${tempo.map((m) => m.displayName).join(" and ")} bring turn-one tempo`
      : "No tempo tool in the lead",
    detail: tempo.length
      ? "Fake Out, redirection or speed control on turn one is how you get a free move out of the opening."
      : "Both leads have to spend turn one attacking or protecting, which lets them dictate the opening.",
    verdict: tempo.length ? "good" : "neutral",
    evidence: "derived",
    points: Math.min(30, tempo.length * 18),
  });

  const speedOf = (member: BattleMember) => {
    const profile = profileById.get(member.speciesId);
    if (!profile) return 0;
    const stats = computeStats(profile.baseStats, {
      nature: member.set.nature,
      evs: member.set.evs,
    });
    return effectiveSpeed(stats.spe, {
      choiceScarf: /choicescarf/i.test(member.set.item ?? ""),
    });
  };
  const fastestLead = Math.max(...leadMembers.map(speedOf), 0);
  const fastestFoe = Math.max(...opposition.map(speedOf), 0);
  findings.push({
    label: fastestLead >= fastestFoe ? "You move first" : "They move first",
    detail: `Your quicker lead reaches ${fastestLead}; their likeliest opener reaches ${fastestFoe}.`,
    verdict: fastestLead >= fastestFoe ? "good" : "neutral",
    evidence: "derived",
    points: fastestLead >= fastestFoe ? 15 : 5,
  });

  const score = Math.max(
    0,
    Math.min(
      100,
      findings.reduce((sum, finding) => sum + finding.points, 0),
    ),
  );
  return {
    score,
    maxScore: 100,
    findings,
    headline:
      score >= 70
        ? "Good opening. You threaten, you survive, and you have a tempo tool."
        : "This opening concedes turn one. Look for a lead that either threatens or buys a turn.",
    caveat: DRILL_CAVEAT,
  };
}
