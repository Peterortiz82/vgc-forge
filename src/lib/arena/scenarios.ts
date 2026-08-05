import { dispose, replay, sideChoice, viewFor } from "./engine";
import { chooseAction, rankActions, type RankedAction } from "./policy";
import type { AiLevel, BattleSpec, BattleView } from "./types";

/**
 * Scenario puzzles: "here is a position, what do you play?"
 *
 * Because replay is deterministic, a position is a **pointer** — a battle spec
 * plus the choices that lead up to it — not a snapshot of field state. That makes
 * a puzzle small to store, impossible to desynchronise from the engine, and
 * replayable turn by turn.
 *
 * Two sources: any turn of a battle you actually played, and positions generated
 * by letting two AIs play and freezing where the position is interesting. Both end
 * up in the same shape.
 */

export type ScenarioSpec = {
  battle: BattleSpec;
  /** The choices that produce the position, in order. */
  history: string[];
  /** The turn number the position sits on, for display. */
  turn: number;
};

export type Scenario = {
  spec: ScenarioSpec;
  label: string;
  difficulty: "straightforward" | "tricky" | "brutal";
  /** Why this position is worth practising. */
  reason: string;
};

export type ScenarioGrade = {
  /** 0-100, from how much value the answer gives up against the best line. */
  score: number;
  /** The answer as given. */
  answer: string;
  /** Where it ranked among the lines considered. */
  rank: number;
  /** How much worse than the best line, in evaluator units. */
  regret: number;
  best: RankedAction;
  /** The full ranking, so the feedback can show the alternatives. */
  ranked: RankedAction[];
  headline: string;
  caveat: string;
};

export const SCENARIO_CAVEAT =
  "Graded by the same one-turn search the Tournament opponent uses: it weighs exact simulator damage both ways, the speed order, and whether a Protect wastes your turn. It looks one turn ahead, so it will undervalue a slow setup that pays off later.";

/**
 * Rebuilds a position and returns the view the player is asked to solve.
 * Undefined when the stored history no longer replays, which means the engine
 * changed underneath the puzzle.
 */
export function positionFor(
  spec: ScenarioSpec,
  side: "p1" | "p2" = "p1",
): BattleView | undefined {
  const result = replay(spec.battle, spec.history);
  try {
    if (result.rejected) return undefined;
    if (result.battle.ended) return undefined;
    return viewFor(result.battle, side, {
      withMoves: true,
      withFoeMoves: true,
    });
  } finally {
    dispose(result.battle);
  }
}

/**
 * How interesting a position is to practise.
 *
 * Rewards positions where the choice actually matters: a wide spread between the
 * best and worst line means there is something to get right, and a near-tie at the
 * top means the position is genuinely difficult rather than obvious.
 */
function interest(ranked: RankedAction[]): {
  score: number;
  difficulty: Scenario["difficulty"];
  reason: string;
} {
  if (ranked.length < 2)
    return {
      score: 0,
      difficulty: "straightforward",
      reason: "Only one line.",
    };
  const best = ranked[0].value;
  const worst = ranked[ranked.length - 1].value;
  const spread = best - worst;
  const runnerUpGap = best - ranked[1].value;
  // A big spread means the wrong choice is costly; a small gap at the top means
  // the right choice is not obvious. Both make a position worth solving.
  const score = spread + (runnerUpGap < 1 ? 4 : 0);
  const difficulty =
    runnerUpGap < 0.8
      ? "brutal"
      : runnerUpGap < 2.5
        ? "tricky"
        : "straightforward";
  const reason =
    runnerUpGap < 0.8
      ? "Two lines are almost equal — the difference is in the read, not the numbers."
      : spread > 12
        ? "The wrong line here costs a Pokémon."
        : "There is a clearly better line to find.";
  return { score, difficulty, reason };
}

/**
 * Generates puzzles by letting two AIs play a battle out and freezing the turns
 * where the decision matters most.
 *
 * Uses Coach for both sides rather than Tournament: the positions should look like
 * a normal game, and a one-ply searcher on both sides tends to produce cagey
 * play rather than the messy midgames that are worth practising.
 */
export function generateScenarios(
  spec: BattleSpec,
  options: { count?: number; maxTurns?: number; level?: AiLevel } = {},
): Scenario[] {
  const count = options.count ?? 3;
  const maxTurns = options.maxTurns ?? 12;
  const level = options.level ?? "coach";
  const candidates: (Scenario & { interest: number })[] = [];
  const history: string[] = [];

  for (let step = 0; step < maxTurns * 4; step += 1) {
    const result = replay(spec, history);
    const battle = result.battle;
    try {
      if (result.rejected || battle.ended || battle.turn > maxTurns) break;
      let progressed = false;
      for (const side of ["p1", "p2"] as const) {
        const view = viewFor(battle, side, {
          withMoves: true,
          withFoeMoves: true,
        });
        if (view.request.kind === "wait" || view.request.kind === "done")
          continue;
        // Only the player's own move decisions make puzzles.
        if (side === "p1" && view.request.kind === "move") {
          const ranked = rankActions(
            view,
            history.filter((choice) => choice.startsWith("p2|")),
          );
          const rating = interest(ranked);
          if (rating.score > 0)
            candidates.push({
              spec: { battle: spec, history: [...history], turn: battle.turn },
              label: `Turn ${battle.turn}: ${describePosition(view)}`,
              difficulty: rating.difficulty,
              reason: rating.reason,
              interest: rating.score,
            });
        }
        const command = chooseAction({
          view,
          level,
          seed: spec.seed,
          choiceIndex: history.length,
          opponentHistory: history.filter((choice) =>
            choice.startsWith(side === "p1" ? "p2|" : "p1|"),
          ),
        });
        if (!command) continue;
        history.push(sideChoice(side, command));
        progressed = true;
      }
      if (!progressed) break;
    } finally {
      dispose(battle);
    }
  }

  return candidates
    .sort((a, b) => b.interest - a.interest || a.spec.turn - b.spec.turn)
    .slice(0, count)
    .map(({ interest: _interest, ...scenario }) => scenario);
}

/** "Kingambit + Incineroar vs Charizard-Mega-Y + Basculegion, both at 60%" */
function describePosition(view: BattleView): string {
  const names = (side: "player" | "opponent") =>
    view[side].active
      .filter((mon) => mon && !mon.fainted)
      .map((mon) => `${mon!.displayName} ${mon!.hpPercent}%`)
      .join(" + ");
  return `${names("player")} vs ${names("opponent")}`;
}

/**
 * Grades an answer by regret rather than right-or-wrong.
 *
 * A line that is second-best by a hair should not score the same as one that
 * throws a Pokémon away, and telling someone *how much* their choice cost is the
 * part that teaches.
 */
export function gradeScenario(
  view: BattleView,
  answer: string,
  opponentHistory: string[] = [],
): ScenarioGrade {
  const ranked = rankActions(view, opponentHistory, 16);
  const best = ranked[0];
  const normalise = (command: string) =>
    command
      .split(",")
      .map((part) => part.trim())
      .join(", ");
  const target = normalise(answer);
  const index = ranked.findIndex(
    (entry) => normalise(entry.command) === target,
  );
  const match = index >= 0 ? ranked[index] : undefined;
  const spread = Math.max(1, best.value - ranked[ranked.length - 1].value);
  const regret = match ? match.regret : spread;
  // Scaled against the position's own spread, so an easy position cannot punish
  // you as hard as a decisive one.
  const score = Math.max(0, Math.round(100 * (1 - regret / spread)));
  return {
    score,
    answer,
    rank: index >= 0 ? index + 1 : ranked.length + 1,
    regret,
    best,
    ranked,
    headline:
      index === 0
        ? "That is the best line available."
        : regret < spread * 0.15
          ? "Close to optimal — the difference is small enough to be a matter of read."
          : match
            ? `Gives up ground: ${best.summary} was stronger.`
            : "That line was not among the ones considered, which usually means it gives up the turn.",
    caveat: SCENARIO_CAVEAT,
  };
}
