// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  dispose,
  levelFor,
  logForSide,
  pickedTeamSize,
  readableLog,
  replay,
  sideChoice,
  viewFor,
} from "@/lib/arena/engine";
import type { BattleSpec } from "@/lib/arena/types";
import { FORMAT_ID, OPPONENT_TEAM, PLAYER_TEAM } from "./helpers/arena";

/**
 * The arena's central claim is that a battle is a pure function of its stored
 * inputs. Everything else — resumability, turn-by-turn review, scenario puzzles,
 * and a deterministic AI — rests on that, so it is what this file pins down.
 */

const spec: BattleSpec = {
  formatId: FORMAT_ID,
  seed: "1,2,3,4",
  player: PLAYER_TEAM,
  opponent: OPPONENT_TEAM,
};

const PREVIEW = [sideChoice("p1", "team 1234"), sideChoice("p2", "team 1234")];

describe("format rules come from the format", () => {
  it("reads level and bring size rather than assuming them", () => {
    expect(levelFor(FORMAT_ID)).toBe(50);
    expect(pickedTeamSize(FORMAT_ID)).toBe(4);
  });
});

describe("replay", () => {
  it("opens at team preview with the format's bring size", () => {
    const { battle } = replay(spec, []);
    try {
      const view = viewFor(battle, "p1", { withMoves: false });
      expect(view.request).toEqual({ kind: "teampreview", maxChosen: 4 });
      expect(view.turn).toBe(0);
    } finally {
      dispose(battle);
    }
  });

  it("normalizes every Pokémon to the format's level", () => {
    // `Battle` does not apply adjustLevel — that happens in TeamValidator — so a
    // team handed straight to setPlayer keeps whatever level it carries. If this
    // regresses, in-battle damage silently stops matching the benchmarks.
    const { battle } = replay(spec, PREVIEW);
    try {
      const levels = [...battle.p1.pokemon, ...battle.p2.pokemon].map(
        (mon) => mon.level,
      );
      expect(new Set(levels)).toEqual(new Set([50]));
    } finally {
      dispose(battle);
    }
  });

  it("produces an identical log for the same seed and choices", () => {
    const choices = [
      ...PREVIEW,
      sideChoice("p1", "move 1 1, move 2 1"),
      // Both p2 leads open with spread moves, which take no target argument.
      sideChoice("p2", "move 1, move 1"),
    ];
    const a = replay(spec, choices);
    const b = replay(spec, choices);
    try {
      expect(a.rejected).toBeUndefined();
      expect(b.rejected).toBeUndefined();
      expect(a.battle.log).toEqual(b.battle.log);
      expect(a.battle.turn).toBe(b.battle.turn);
    } finally {
      dispose(a.battle);
      dispose(b.battle);
    }
  });

  it("diverges when the seed changes, so the seed is load-bearing", () => {
    const choices = [...PREVIEW, sideChoice("p1", "move 1 1, move 2 1")];
    const a = replay(spec, choices);
    const b = replay({ ...spec, seed: "9,9,9,9" }, choices);
    try {
      expect(a.battle.log).not.toEqual(b.battle.log);
    } finally {
      dispose(a.battle);
      dispose(b.battle);
    }
  });

  it("reports a rejected choice instead of throwing", () => {
    const result = replay(spec, [...PREVIEW, sideChoice("p1", "move 9 9")]);
    try {
      expect(result.rejected).toBeDefined();
      // The accepted prefix is preserved so callers can still show the battle.
      expect(result.accepted).toEqual(PREVIEW);
    } finally {
      dispose(result.battle);
    }
  });

  it("treats a side that has already chosen as waiting", () => {
    // Showdown leaves activeRequest in place after a side answers, and `choose`
    // silently overwrites rather than erroring — so without this, a driver loop
    // re-submits forever and the turn never resolves.
    const { battle } = replay(spec, [
      ...PREVIEW,
      sideChoice("p1", "move 1 1, move 2 1"),
    ]);
    try {
      expect(viewFor(battle, "p1", { withMoves: false }).request.kind).toBe(
        "wait",
      );
      expect(viewFor(battle, "p2", { withMoves: false }).request.kind).toBe(
        "move",
      );
    } finally {
      dispose(battle);
    }
  });
});

describe("perspective", () => {
  it("puts the requested side in `player`", () => {
    const { battle } = replay(spec, PREVIEW);
    try {
      const mine = viewFor(battle, "p1", { withMoves: false });
      const theirs = viewFor(battle, "p2", { withMoves: false });
      expect(mine.player.name).toBe("You");
      expect(theirs.player.name).toBe("Opponent");
      expect(mine.player.active[0]?.displayName).toBe(
        theirs.opponent.active[0]?.displayName,
      );
    } finally {
      dispose(battle);
    }
  });

  it("offers only moves the engine permits, with exact damage", () => {
    const { battle } = replay(spec, PREVIEW);
    try {
      const view = viewFor(battle, "p1", { withMoves: true });
      const attacker = view.player.active[0]!;
      expect(attacker.moves?.length).toBeGreaterThan(0);
      const damaging = attacker.moves!.filter((move) => move.basePower > 0);
      expect(damaging.length).toBeGreaterThan(0);
      // Every damaging move carries a preview against a live foe.
      expect(damaging.some((move) => (move.damage?.length ?? 0) > 0)).toBe(
        true,
      );
      // Status moves never do.
      const status = attacker.moves!.find((move) => move.category === "Status");
      expect(status?.damage).toBeUndefined();
    } finally {
      dispose(battle);
    }
  });

  it("leaves the log unpolluted by damage previews", () => {
    // Previews call into the engine's damage pipeline, which can emit protocol
    // lines; the extractor snapshots and restores the log to prevent that.
    const { battle } = replay(spec, PREVIEW);
    try {
      const before = battle.log.length;
      viewFor(battle, "p1", { withMoves: true, withFoeMoves: true });
      expect(battle.log.length).toBe(before);
    } finally {
      dispose(battle);
    }
  });
});

describe("hidden information", () => {
  it("gives each side only its own half of a split message", () => {
    const log = [
      "|split|p1",
      "|-damage|p1a: Kingambit|120/177",
      "|-damage|p1a: Kingambit|68/100",
      "|turn|2",
    ];
    // p1 sees exact HP; everyone else sees the percentage.
    expect(logForSide(log, "p1")).toEqual([
      "|-damage|p1a: Kingambit|120/177",
      "|turn|2",
    ]);
    expect(logForSide(log, "p2")).toEqual([
      "|-damage|p1a: Kingambit|68/100",
      "|turn|2",
    ]);
  });
});

describe("readable log", () => {
  it("turns protocol lines into sentences", () => {
    const entries = readableLog([
      "|turn|3",
      "|move|p1a: Kingambit|Kowtow Cleave|p2a: Torkoal",
      "|-supereffective|p2a: Torkoal",
      "|-damage|p2a: Torkoal|0 fnt",
      "|faint|p2a: Torkoal",
    ]);
    expect(entries.map((entry) => entry.text)).toEqual([
      "Turn 3",
      "Kingambit used Kowtow Cleave.",
      "It was super effective.",
      "Torkoal dropped to 0%.",
      "Torkoal fainted.",
    ]);
    expect(entries[0].turn).toBe(3);
    expect(entries[4].side).toBe("opponent");
  });

  it("drops protocol it does not understand rather than leaking it", () => {
    expect(readableLog(["|unrecognised|whatever", "not protocol"])).toEqual([]);
  });
});
