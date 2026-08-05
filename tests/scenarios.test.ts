// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  generateScenarios,
  gradeScenario,
  positionFor,
  type ScenarioSpec,
} from "@/lib/arena/scenarios";
import { rankActions } from "@/lib/arena/policy";
import { sideChoice } from "@/lib/arena/engine";
import type { BattleSpec } from "@/lib/arena/types";
import { FORMAT_ID, OPPONENT_TEAM, PLAYER_TEAM } from "./helpers/arena";

/**
 * A scenario puzzle stores a *pointer* into a replay — a battle spec plus the
 * choices leading up to a turn — never a snapshot of field state. That is what
 * makes a puzzle small, impossible to desynchronise from the engine, and
 * re-attemptable.
 */

const battle: BattleSpec = {
  formatId: FORMAT_ID,
  seed: "3,1,4,1",
  player: PLAYER_TEAM,
  opponent: OPPONENT_TEAM,
};

const spec: ScenarioSpec = {
  battle,
  history: [sideChoice("p1", "team 1234"), sideChoice("p2", "team 1234")],
  turn: 1,
};

describe("positions", () => {
  it("rebuilds the same position every time", () => {
    const once = positionFor(spec);
    const twice = positionFor(spec);
    expect(once).toBeDefined();
    expect(once!.turn).toBe(1);
    expect(JSON.stringify(once)).toBe(JSON.stringify(twice));
  });

  it("gives the solver a move decision with damage previews", () => {
    const view = positionFor(spec)!;
    expect(view.request.kind).toBe("move");
    const attacker = view.player.active[0]!;
    expect(attacker.moves?.some((move) => (move.damage?.length ?? 0) > 0)).toBe(
      true,
    );
    // The foe's threats are visible too, which Open Team Sheets makes fair.
    expect(view.opponent.active[0]?.moves?.length).toBeGreaterThan(0);
  });

  it("returns undefined when the history no longer replays", () => {
    expect(
      positionFor({ ...spec, history: [...spec.history, "p1|move 9 9"] }),
    ).toBeUndefined();
  });
});

describe("generation", () => {
  const scenarios = generateScenarios(battle, { count: 3, maxTurns: 8 });

  it("produces positions with a difficulty and a reason", () => {
    expect(scenarios.length).toBeGreaterThan(0);
    for (const scenario of scenarios) {
      expect(["straightforward", "tricky", "brutal"]).toContain(
        scenario.difficulty,
      );
      expect(scenario.reason).not.toBe("");
      expect(scenario.label).toMatch(/^Turn \d+:/);
      expect(scenario.spec.turn).toBeGreaterThan(0);
    }
  });

  it("produces positions that actually rebuild", () => {
    for (const scenario of scenarios)
      expect(positionFor(scenario.spec)).toBeDefined();
  });

  it("is reproducible for the same seed", () => {
    const again = generateScenarios(battle, { count: 3, maxTurns: 8 });
    expect(again.map((s) => s.label)).toEqual(scenarios.map((s) => s.label));
  });
});

describe("grading", () => {
  const view = positionFor(spec)!;
  const ranked = rankActions(view, []);

  it("gives the best line full marks", () => {
    const grade = gradeScenario(view, ranked[0].command);
    expect(grade.score).toBe(100);
    expect(grade.rank).toBe(1);
    expect(grade.regret).toBe(0);
    expect(grade.headline).toMatch(/best line/);
  });

  it("scores by regret rather than right-or-wrong", () => {
    const worst = ranked[ranked.length - 1];
    const middling = ranked[Math.floor(ranked.length / 2)];
    const worstGrade = gradeScenario(view, worst.command);
    const middlingGrade = gradeScenario(view, middling.command);
    expect(middlingGrade.score).toBeGreaterThan(worstGrade.score);
    expect(middlingGrade.score).toBeLessThan(100);
  });

  it("always names the stronger line so the answer teaches something", () => {
    const grade = gradeScenario(view, ranked[ranked.length - 1].command);
    expect(grade.best.command).toBe(ranked[0].command);
    expect(grade.best.summary).not.toBe("");
    expect(grade.ranked.length).toBeGreaterThan(1);
  });

  it("tolerates whitespace differences in the answer", () => {
    const spaced = ranked[0].command.replace(/,\s*/g, " ,  ");
    expect(gradeScenario(view, spaced).rank).toBe(1);
  });

  it("states the limits of a one-turn search", () => {
    expect(gradeScenario(view, ranked[0].command).caveat).toMatch(
      /one turn ahead/,
    );
  });
});
