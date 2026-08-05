import { describe, expect, it } from "vitest";

import { formatSpread, parseSpread } from "@/lib/competitive/spreads";
import {
  applyToggles,
  buildSpeedTiers,
  compareSpeed,
  neighbours,
} from "@/lib/speed/tiers";
import type { CompetitiveSnapshot } from "@/lib/competitive/models";
import { profileFor } from "./helpers/arena";

/**
 * Speed tiers are the one table a player memorises, so the ordering and the
 * modifiers have to be exactly right — and each row has to keep saying which
 * spread produced its number, because these are the *most used* builds rather
 * than the only ones.
 */

const snapshot = (): CompetitiveSnapshot => ({
  schemaVersion: 1,
  datasets: [],
  profiles: [
    profileFor(
      "aerodactylmega",
      "Aerodactyl-Mega",
      { hp: 80, atk: 135, def: 85, spa: 70, spd: 95, spe: 150 },
      ["Rock", "Flying"],
    ),
    profileFor(
      "kingambit",
      "Kingambit",
      { hp: 100, atk: 135, def: 120, spa: 60, spd: 85, spe: 50 },
      ["Dark", "Steel"],
    ),
    profileFor(
      "torkoal",
      "Torkoal",
      { hp: 70, atk: 85, def: 140, spa: 85, spd: 70, spe: 20 },
      ["Fire"],
    ),
  ],
  sets: [],
  species: [
    {
      speciesId: "aerodactylmega",
      usage: { speciesId: "aerodactylmega", usage: 0.086, rawCount: 100 },
      abilities: [],
      items: [{ name: "aerodactylite", usage: 1 }],
      moves: [],
      teraTypes: [],
      natures: [],
      spreads: [{ name: "Jolly:22/12/0/0/0/32", usage: 0.23 }],
      checksAndCounters: [],
      roles: [],
    },
    {
      speciesId: "kingambit",
      usage: { speciesId: "kingambit", usage: 0.492, rawCount: 900 },
      abilities: [],
      items: [{ name: "blackglasses", usage: 0.4 }],
      moves: [],
      teraTypes: [],
      natures: [],
      spreads: [{ name: "Adamant:2/32/0/0/0/32", usage: 0.05 }],
      checksAndCounters: [],
      roles: [],
    },
    {
      speciesId: "torkoal",
      usage: { speciesId: "torkoal", usage: 0.02, rawCount: 40 },
      abilities: [],
      items: [{ name: "charcoal", usage: 0.46 }],
      moves: [],
      teraTypes: [],
      natures: [],
      spreads: [{ name: "Modest:32/0/0/32/2/0", usage: 0.46 }],
      checksAndCounters: [],
      roles: [],
    },
  ],
  teammates: [],
  metaThreats: [],
});

describe("spread parsing", () => {
  it("reads the chaos wire format", () => {
    expect(parseSpread("Jolly:0/32/0/0/4/32")).toEqual({
      nature: "Jolly",
      evs: { hp: 0, atk: 32, def: 0, spa: 0, spd: 4, spe: 32 },
    });
  });

  it("tolerates whitespace after the colon", () => {
    expect(parseSpread("Timid: 2/0/0/32/0/32")?.nature).toBe("Timid");
  });

  it("returns undefined for anything else", () => {
    expect(parseSpread(undefined)).toBeUndefined();
    expect(parseSpread("Jolly")).toBeUndefined();
    expect(parseSpread("Jolly:0/32/0/0/4")).toBeUndefined();
  });

  it("round-trips", () => {
    const value = "Adamant:2/32/0/0/0/32";
    expect(formatSpread(parseSpread(value)!)).toBe(value);
  });
});

describe("speed tiers", () => {
  const rows = buildSpeedTiers(snapshot());

  it("uses the Champions formula on the most-used spread", () => {
    const aero = rows.find((row) => row.speciesId === "aerodactylmega")!;
    // 150 base + 32 EVs + 20, then Jolly's x1.1 = 222.
    expect(aero.speed).toBe(222);
    expect(aero.spreadLabel).toBe("Jolly 22 HP / 12 Atk / 32 Spe");
    // The share is stated so nobody reads it as the only build.
    expect(aero.spreadShare).toBeCloseTo(0.23, 5);
  });

  it("sorts fastest first", () => {
    expect(rows.map((row) => row.speciesId)).toEqual([
      "aerodactylmega",
      "kingambit",
      "torkoal",
    ]);
  });

  it("doubles everything under Tailwind", () => {
    const tailwind = applyToggles(rows, { tailwind: true });
    for (const row of tailwind) expect(row.modifiedSpeed).toBe(row.speed * 2);
  });

  it("inverts the order under Trick Room without changing a number", () => {
    const trickRoom = applyToggles(rows, { trickRoom: true });
    expect(trickRoom.map((row) => row.speciesId)).toEqual([
      "torkoal",
      "kingambit",
      "aerodactylmega",
    ]);
    for (const row of trickRoom) expect(row.modifiedSpeed).toBe(row.speed);
  });

  it("applies Icy Wind as a stage", () => {
    const chilled = applyToggles(rows, { stage: -1 });
    expect(chilled[0].modifiedSpeed).toBe(148);
  });

  it("filters by usage when asked", () => {
    expect(buildSpeedTiers(snapshot(), { minUsage: 0.05 })).toHaveLength(2);
  });
});

describe("outspeed comparisons", () => {
  const field = applyToggles(buildSpeedTiers(snapshot()), {});

  it("counts what a given speed beats", () => {
    const kingambit = field.find((row) => row.speciesId === "kingambit")!;
    const comparison = compareSpeed(kingambit.modifiedSpeed, field);
    expect(comparison.faster).toBe(1);
    expect(comparison.slower).toBe(1);
    // It ties with itself, because it is in the field being compared against.
    expect(comparison.ties).toBe(1);
  });

  it("flips the percentile under Trick Room, where slower is better", () => {
    const slowest = field[field.length - 1];
    const normal = compareSpeed(slowest.modifiedSpeed, field);
    const inverted = compareSpeed(slowest.modifiedSpeed, field, {
      trickRoom: true,
    });
    expect(normal.percentile).toBeLessThan(inverted.percentile);
  });

  it("names the Pokémon immediately above and below", () => {
    const kingambit = field.find((row) => row.speciesId === "kingambit")!;
    const around = neighbours(kingambit.modifiedSpeed, field, 1);
    expect(around.above.map((row) => row.speciesId)).toEqual([
      "aerodactylmega",
    ]);
    expect(around.below.map((row) => row.speciesId)).toEqual(["torkoal"]);
  });
});
