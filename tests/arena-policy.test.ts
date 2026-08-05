// @vitest-environment node
import { describe, expect, it } from "vitest";

import { dispose, replay, sideChoice, viewFor } from "@/lib/arena/engine";
import { chooseAction, protectTendency, rankActions } from "@/lib/arena/policy";
import { createPrng } from "@/lib/arena/prng";
import { AI_LEVELS, type AiLevel, type BattleSpec } from "@/lib/arena/types";
import { FORMAT_ID, OPPONENT_TEAM, PLAYER_TEAM } from "./helpers/arena";

/**
 * Two properties matter here, and a regression in either breaks the arena
 * outright:
 *
 * 1. **Determinism.** The AI is replayed from stored state on every request, so a
 *    decision that depends on anything but that state makes every battle diverge.
 * 2. **Legality.** Every command the AI emits is fed straight to the engine with
 *    `strictChoices`, so an illegal one desynchronises the battle. Targeting is
 *    the sharp edge: spread moves and locked moves must be issued bare, while
 *    Encore and Parting Shot still need a slot number.
 */

const spec: BattleSpec = {
  formatId: FORMAT_ID,
  seed: "1,2,3,4",
  player: PLAYER_TEAM,
  opponent: OPPONENT_TEAM,
};

const LEVELS: AiLevel[] = ["random", "coach", "tournament"];

/** Plays a whole battle with both sides driven by the policy layer. */
function playOut(
  p1: AiLevel,
  p2: AiLevel,
  seed: string,
): { choices: string[]; ended: boolean; turns: number; rejected?: string } {
  const battleSpec = { ...spec, seed };
  const choices: string[] = [];
  for (let step = 0; step < 200; step += 1) {
    const attempt = replay(battleSpec, choices);
    try {
      if (attempt.rejected)
        return {
          choices,
          ended: false,
          turns: attempt.battle.turn,
          rejected: `${attempt.rejected.choice}: ${attempt.rejected.reason}`,
        };
      if (attempt.battle.ended)
        return { choices, ended: true, turns: attempt.battle.turn };
      let progressed = false;
      for (const side of ["p1", "p2"] as const) {
        const view = viewFor(attempt.battle, side, {
          withMoves: true,
          withFoeMoves: true,
        });
        if (view.request.kind === "wait" || view.request.kind === "done")
          continue;
        const command = chooseAction({
          view,
          level: side === "p1" ? p1 : p2,
          seed,
          choiceIndex: choices.length,
          opponentHistory: choices.filter((choice) =>
            choice.startsWith(side === "p1" ? "p2|" : "p1|"),
          ),
        });
        if (!command) continue;
        choices.push(sideChoice(side, command));
        progressed = true;
      }
      if (!progressed)
        return { choices, ended: false, turns: attempt.battle.turn };
    } finally {
      dispose(attempt.battle);
    }
  }
  return { choices, ended: false, turns: 0 };
}

describe("AI determinism", () => {
  for (const level of LEVELS)
    it(`replays identically at the ${level} level`, () => {
      const first = playOut(level, level, "5,6,7,8");
      const second = playOut(level, level, "5,6,7,8");
      expect(first.choices).toEqual(second.choices);
    });

  it("changes its play when the seed changes", () => {
    // Otherwise the seed would not be doing anything and every battle would be
    // the same game.
    const a = playOut("random", "random", "1,1,1,1");
    const b = playOut("random", "random", "2,2,2,2");
    expect(a.choices).not.toEqual(b.choices);
  });

  it("never consults a source of randomness it was not given", () => {
    const { battle } = replay(spec, [
      sideChoice("p1", "team 1234"),
      sideChoice("p2", "team 1234"),
    ]);
    try {
      const view = viewFor(battle, "p1", {
        withMoves: true,
        withFoeMoves: true,
      });
      const context = {
        view,
        level: "tournament" as AiLevel,
        seed: spec.seed,
        choiceIndex: 2,
        opponentHistory: [],
      };
      const results = Array.from({ length: 5 }, () => chooseAction(context));
      expect(new Set(results).size).toBe(1);
    } finally {
      dispose(battle);
    }
  });
});

describe("AI legality", () => {
  for (const level of LEVELS)
    it(`never emits a rejected choice at the ${level} level`, () => {
      // Several seeds, because whether a spread move, a locked move or a forced
      // switch comes up at all depends on how the battle unfolds.
      for (const seed of ["1,2,3,4", "7,7,1,1", "3,9,4,2", "8,2,6,5"]) {
        const result = playOut(level, level, seed);
        expect(result.rejected).toBeUndefined();
      }
    });

  it("finishes battles rather than stalling", () => {
    const result = playOut("coach", "coach", "4,5,6,7");
    expect(result.ended).toBe(true);
    expect(result.turns).toBeGreaterThan(0);
  });
});

describe("AI strength ordering", () => {
  it("declares three levels with distinct descriptions", () => {
    expect(AI_LEVELS.map((level) => level.id)).toEqual(LEVELS);
    expect(new Set(AI_LEVELS.map((level) => level.description)).size).toBe(3);
  });

  it("makes Coach differ from Random in the same position", () => {
    const { battle } = replay(spec, [
      sideChoice("p1", "team 1234"),
      sideChoice("p2", "team 1234"),
    ]);
    try {
      const view = viewFor(battle, "p1", {
        withMoves: true,
        withFoeMoves: true,
      });
      const base = {
        view,
        seed: spec.seed,
        choiceIndex: 2,
        opponentHistory: [],
      };
      // Coach picks its highest-value line; a uniform pick almost never agrees
      // across every seed, so at least one must differ.
      const coach = chooseAction({ ...base, level: "coach" });
      const randoms = Array.from({ length: 6 }, (_, index) =>
        chooseAction({ ...base, level: "random", choiceIndex: index }),
      );
      expect(randoms.some((choice) => choice !== coach)).toBe(true);
    } finally {
      dispose(battle);
    }
  });
});

describe("opponent modelling", () => {
  it("starts from a flat prior with no history", () => {
    expect(protectTendency([])).toBeCloseTo(0.2, 5);
  });

  it("raises its estimate with protects and lowers it with attacks", () => {
    const attacksOnly = protectTendency([
      "p1|move 1 1",
      "p1|move 2 1",
      "p1|move 1 1",
    ]);
    const protectsOnly = protectTendency([
      "p1|move protect",
      "p1|move protect",
      "p1|move protect",
    ]);
    expect(protectsOnly).toBeGreaterThan(attacksOnly);
    // A longer run of attacks is stronger evidence, so the estimate keeps falling.
    const manyAttacks = protectTendency(
      Array.from({ length: 8 }, () => "p1|move 1 1"),
    );
    expect(manyAttacks).toBeLessThan(attacksOnly);
  });

  it("shrinks toward the prior so one Protect is not conclusive", () => {
    expect(protectTendency(["p1|move protect"])).toBeLessThan(0.5);
  });
});

describe("action ranking", () => {
  it("ranks every legal line so any answer can be graded", () => {
    const { battle } = replay(spec, [
      sideChoice("p1", "team 1234"),
      sideChoice("p2", "team 1234"),
    ]);
    try {
      const view = viewFor(battle, "p1", {
        withMoves: true,
        withFoeMoves: true,
      });
      const ranked = rankActions(view, [], 40);
      expect(ranked.length).toBeGreaterThan(4);
      // Sorted best-first, with the best line at zero regret.
      expect(ranked[0].regret).toBe(0);
      for (let index = 1; index < ranked.length; index += 1) {
        expect(ranked[index].value).toBeLessThanOrEqual(
          ranked[index - 1].value,
        );
        expect(ranked[index].regret).toBeGreaterThanOrEqual(0);
      }
      // Summaries are read by a person being coached, so they must use display
      // names rather than the lowercase ids the sets are stored with.
      const rawIds = PLAYER_TEAM.flatMap((member) =>
        member.set.moves.map((move) => move.toLowerCase().replace(/\W/g, "")),
      )
        // Multi-word ids only: a Protect action is deliberately rendered as the
        // verb "protects", which would otherwise look like the raw id.
        .filter((id) => id.length > 6 && id !== "protect");
      const summaries = ranked.map((line) => line.summary).join(" | ");
      for (const id of rawIds) expect(summaries).not.toContain(id);
      // And at least one line should actually name a move.
      expect(summaries).toMatch(/Kowtow Cleave|Iron Head|Moonblast|Tailwind/);
    } finally {
      dispose(battle);
    }
  });
});

describe("seeded prng", () => {
  it("is reproducible for the same inputs and different for others", () => {
    const draw = (...parts: (string | number)[]) => {
      const prng = createPrng(...parts);
      return [prng.next(), prng.next(), prng.int(10)];
    };
    expect(draw("seed", 1)).toEqual(draw("seed", 1));
    expect(draw("seed", 1)).not.toEqual(draw("seed", 2));
  });

  it("stays inside its bounds", () => {
    const prng = createPrng("bounds");
    for (let index = 0; index < 200; index += 1) {
      const value = prng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      expect(prng.int(4)).toBeLessThan(4);
    }
    expect(prng.pick([])).toBeUndefined();
  });
});
