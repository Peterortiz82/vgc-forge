// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  DamageArena,
  calculateDamage,
  damageEntity,
  sideCapacity,
} from "@/lib/damage/oracle";
import { computeStats } from "@/lib/pokemon/stats";
import {
  FORMAT_ID,
  GARCHOMP,
  KINGAMBIT,
  SINISTCHA,
  TORKOAL,
  WHIMSICOTT,
} from "./helpers/arena";

/**
 * Damage comes from the simulator rather than a calculator library.
 *
 * The roadmap asked for `@smogon/calc`, but it cannot be correct here: Champions
 * replaces the stat formula *and* changes the base power or accuracy of two dozen
 * moves, so a mainline calculator fed Champions data prints confidently wrong
 * numbers. These tests pin the properties that make the simulator-backed oracle
 * trustworthy — that it is deterministic, symmetric with itself, and never throws.
 */

const entity = (member: typeof KINGAMBIT) =>
  damageEntity({ displayName: member.displayName }, member.set);

describe("side capacity", () => {
  it("comes from the format, not a constant", () => {
    // Doubles needs two bodies per side; bring-four caps the maximum. Passing one
    // or six silently fails, which is why callers batch against this.
    expect(sideCapacity(FORMAT_ID)).toEqual({ min: 2, max: 4 });
  });
});

describe("damage rolls", () => {
  it("returns sixteen ascending rolls", () => {
    const outcome = calculateDamage(
      FORMAT_ID,
      entity(KINGAMBIT),
      entity(SINISTCHA),
      "Kowtow Cleave",
    );
    expect(outcome).toBeDefined();
    expect(outcome!.rolls).toHaveLength(16);
    for (let index = 1; index < 16; index += 1)
      expect(outcome!.rolls[index]).toBeGreaterThanOrEqual(
        outcome!.rolls[index - 1],
      );
    // The spread between the lowest and highest roll is the engine's 85-100%.
    expect(outcome!.minDamage / outcome!.maxDamage).toBeGreaterThan(0.8);
    expect(outcome!.minDamage / outcome!.maxDamage).toBeLessThan(1);
  });

  it("contains no critical-hit outlier", () => {
    // Leaving `willCrit` undefined makes the engine roll for a crit and consume
    // the PRNG, which used to plant a stray 1.5x value in the middle of the list.
    const outcome = calculateDamage(
      FORMAT_ID,
      entity(GARCHOMP),
      entity(TORKOAL),
      "Rock Slide",
    )!;
    const jumps = outcome.rolls
      .slice(1)
      .map((value, index) => value / outcome.rolls[index]);
    for (const jump of jumps) expect(jump).toBeLessThan(1.1);
  });

  it("is reproducible", () => {
    const once = calculateDamage(
      FORMAT_ID,
      entity(KINGAMBIT),
      entity(SINISTCHA),
      "Iron Head",
    );
    const twice = calculateDamage(
      FORMAT_ID,
      entity(KINGAMBIT),
      entity(SINISTCHA),
      "Iron Head",
    );
    expect(once).toEqual(twice);
  });

  it("measures against the defender's real maximum HP", () => {
    const arena = new DamageArena(
      FORMAT_ID,
      [entity(KINGAMBIT), entity(WHIMSICOTT)],
      [entity(SINISTCHA), entity(TORKOAL)],
    );
    try {
      const stats = computeStats(
        // Sinistcha's base stats, so the oracle and the stat engine must agree.
        { hp: 71, atk: 60, def: 106, spa: 121, spd: 80, spe: 70 },
        { nature: SINISTCHA.set.nature, evs: SINISTCHA.set.evs },
      );
      expect(arena.stats("defender", 0)?.hp).toBe(stats.hp);
      const outcome = arena.damage(0, 0, "Kowtow Cleave")!;
      expect(outcome.defenderMaxHp).toBe(stats.hp);
    } finally {
      arena.dispose();
    }
  });

  it("reports a KO only when the top roll actually finishes", () => {
    const outcome = calculateDamage(
      FORMAT_ID,
      entity(KINGAMBIT),
      entity(SINISTCHA),
      "Kowtow Cleave",
    )!;
    expect(outcome.survivesOne).toBe(outcome.maxDamage < outcome.defenderMaxHp);
    if (outcome.koRolls === 16) expect(outcome.koText).toBe("guaranteed OHKO");
    if (outcome.koRolls === 0) expect(outcome.koText).not.toMatch(/OHKO/);
  });
});

describe("graceful degradation", () => {
  it("returns undefined for a status move instead of throwing", () => {
    expect(
      calculateDamage(
        FORMAT_ID,
        entity(WHIMSICOTT),
        entity(TORKOAL),
        "Tailwind",
      ),
    ).toBeUndefined();
  });

  it("returns undefined for a move that does not exist", () => {
    expect(
      calculateDamage(
        FORMAT_ID,
        entity(KINGAMBIT),
        entity(TORKOAL),
        "Not A Real Move",
      ),
    ).toBeUndefined();
  });

  it("refuses an oversized side rather than silently producing nothing", () => {
    // A side larger than the format's bring size fails team preview, leaving an
    // empty field and zeroes everywhere. Better to say so.
    expect(
      () =>
        new DamageArena(
          FORMAT_ID,
          [entity(KINGAMBIT)],
          [
            entity(SINISTCHA),
            entity(TORKOAL),
            entity(GARCHOMP),
            entity(WHIMSICOTT),
            entity(KINGAMBIT),
          ],
        ),
    ).toThrow(/at most/);
  });
});

describe("field and boosts", () => {
  it("applies a stat drop to the attacker", () => {
    const arena = new DamageArena(
      FORMAT_ID,
      [entity(KINGAMBIT), entity(WHIMSICOTT)],
      [entity(SINISTCHA), entity(TORKOAL)],
    );
    try {
      const neutral = arena.damage(0, 0, "Kowtow Cleave")!;
      const intimidated = arena.damage(0, 0, "Kowtow Cleave", {
        attackerBoosts: { atk: -1 },
      })!;
      expect(intimidated.maxDamage).toBeLessThan(neutral.maxDamage);
      // Boosts must not leak into the next query.
      expect(arena.damage(0, 0, "Kowtow Cleave")).toEqual(neutral);
    } finally {
      arena.dispose();
    }
  });

  it("accounts for weather on a Fire move", () => {
    const arena = new DamageArena(
      FORMAT_ID,
      [entity(TORKOAL), entity(GARCHOMP)],
      [entity(SINISTCHA), entity(KINGAMBIT)],
    );
    try {
      // Torkoal's Drought means the baseline is already sun-boosted; forcing rain
      // halves the same Fire move, so the two must differ in the right direction.
      const sunny = arena.damage(0, 0, "Heat Wave")!;
      const rainy = arena.damage(0, 0, "Heat Wave", {
        field: { weather: "raindance" },
      })!;
      expect(rainy.maxDamage).toBeLessThan(sunny.maxDamage);
      // And the weather must not persist into the next query.
      expect(arena.damage(0, 0, "Heat Wave")!.maxDamage).toBe(sunny.maxDamage);
    } finally {
      arena.dispose();
    }
  });

  it("removes the spread penalty when only one target is left", () => {
    const arena = new DamageArena(
      FORMAT_ID,
      [entity(TORKOAL), entity(GARCHOMP)],
      [entity(SINISTCHA), entity(WHIMSICOTT)],
    );
    try {
      const spread = arena.damage(0, 0, "Heat Wave")!;
      const single = arena.damage(0, 0, "Heat Wave", {
        singleTargetRemaining: true,
      })!;
      expect(single.maxDamage).toBeGreaterThan(spread.maxDamage);
    } finally {
      arena.dispose();
    }
  });
});
