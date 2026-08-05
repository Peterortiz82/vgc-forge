// @vitest-environment node
import { describe, expect, it } from "vitest";
import { Battle, Teams } from "pokemon-showdown";

import {
  EV_CAP,
  computeStats,
  effectiveSpeed,
  natureEffect,
  spreadLabel,
  stageMultiply,
} from "@/lib/pokemon/stats";
import { FORMAT_ID } from "./helpers/arena";

/**
 * Node environment because these assertions are checked against the installed
 * simulator, and a 144 MB native dex has no business loading into jsdom.
 *
 * The point of this file is the Champions stat formula. It is not the mainline
 * one — no IVs, no level term, EVs added directly — so if it drifts, every speed
 * tier and every damage benchmark in the app silently becomes wrong by 20-40%.
 * The sim is the authority, so the sim is what we compare against.
 */

const GENGAR = { hp: 60, atk: 65, def: 60, spa: 130, spd: 75, spe: 110 };
const INCINEROAR = { hp: 95, atk: 115, def: 90, spa: 80, spd: 90, spe: 60 };

/** Reads a Pokémon's real in-battle stats out of the simulator. */
function simStats(
  species: string,
  nature: string,
  evs: Record<string, number>,
) {
  const battle = new Battle({
    formatid: FORMAT_ID as never,
    seed: "1,2,3,4",
    strictChoices: false,
  });
  const set = {
    name: "",
    species,
    item: "",
    ability: "",
    moves: ["Tackle"],
    nature,
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, ...evs },
    ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    gender: "",
    shiny: false,
    level: 50,
    happiness: 255,
    pokeball: "",
    hpType: "",
    gigantamax: false,
    dynamaxLevel: 10,
    teraType: "",
  };
  // Doubles needs two bodies per side before anything reaches the field.
  const team = Teams.pack([set, set] as never);
  battle.setPlayer("p1", { name: "a", team });
  battle.setPlayer("p2", { name: "b", team });
  battle.choose("p1", "team 12");
  battle.choose("p2", "team 12");
  const mon = battle.p1.active[0]!;
  const stats = { hp: mon.maxhp, ...mon.storedStats };
  battle.destroy();
  return stats;
}

describe("Champions stat formula", () => {
  it("matches the simulator for a special attacker", () => {
    const evs = { hp: 2, spa: 32, spe: 32 };
    expect(computeStats(GENGAR, { nature: "Timid", evs })).toEqual(
      simStats("Gengar", "Timid", evs),
    );
  });

  it("matches the simulator for a physical wall", () => {
    const evs = { hp: 32, atk: 32 };
    expect(computeStats(INCINEROAR, { nature: "Adamant", evs })).toEqual(
      simStats("Incineroar", "Adamant", evs),
    );
  });

  it("matches the simulator with no investment at all", () => {
    expect(computeStats(GENGAR, { nature: "Serious", evs: {} })).toEqual(
      simStats("Gengar", "Serious", {}),
    );
  });

  it("adds EVs directly rather than dividing by four", () => {
    const none = computeStats(GENGAR, { nature: "Serious" });
    const invested = computeStats(GENGAR, {
      nature: "Serious",
      evs: { spa: 32 },
    });
    // Mainline would add floor(32/4) = 8 at level 50; Champions adds all 32.
    expect(invested.spa - none.spa).toBe(32);
  });

  it("ignores IVs and level, which the formula has no term for", () => {
    const base = computeStats(GENGAR, { nature: "Timid", evs: { spe: 32 } });
    expect(
      computeStats(GENGAR, {
        nature: "Timid",
        evs: { spe: 32 },
        ivs: { spe: 0, spa: 0 },
        level: 100,
      }),
    ).toEqual(base);
  });

  it("caps investment far lower than the mainline games", () => {
    expect(EV_CAP.champions).toBe(32);
    expect(EV_CAP.mainline).toBe(252);
  });
});

describe("mainline stat formula", () => {
  it("still computes the level-50 numbers players know", () => {
    // Kept for the roadmap's historical formats, and so the difference between
    // the two systems can be explained rather than assumed.
    const flutterMane = {
      hp: 55,
      atk: 55,
      def: 55,
      spa: 135,
      spd: 135,
      spe: 135,
    };
    const stats = computeStats(flutterMane, {
      system: "mainline",
      nature: "Timid",
      evs: { hp: 4, spa: 252, spe: 252 },
    });
    expect(stats.spe).toBe(205);
    expect(stats.spa).toBe(187);
    expect(stats.hp).toBe(131);
  });

  it("gives Shedinja exactly one HP", () => {
    const shedinja = { hp: 1, atk: 90, def: 45, spa: 30, spd: 30, spe: 40 };
    expect(computeStats(shedinja, { system: "mainline" }).hp).toBe(1);
  });
});

describe("natures", () => {
  it("reads the boosted and hindered stat from the dex", () => {
    expect(natureEffect("Timid")).toEqual({ plus: "spe", minus: "atk" });
    expect(natureEffect("Jolly")).toEqual({ plus: "spe", minus: "spa" });
  });

  it("treats a neutral nature as no modifier", () => {
    expect(natureEffect("Serious")).toEqual({
      plus: undefined,
      minus: undefined,
    });
  });
});

describe("speed modifiers", () => {
  const gengarSpeed = computeStats(GENGAR, {
    nature: "Timid",
    evs: { spe: 32 },
  }).spe;

  it("doubles for Tailwind", () => {
    expect(effectiveSpeed(gengarSpeed, { tailwind: true })).toBe(
      gengarSpeed * 2,
    );
  });

  it("halves for paralysis and multiplies 1.5x for a Choice Scarf", () => {
    expect(effectiveSpeed(200, { paralysis: true })).toBe(100);
    expect(effectiveSpeed(200, { choiceScarf: true })).toBe(300);
  });

  it("applies Icy Wind as a stat stage, not a flat multiplier", () => {
    expect(stageMultiply(222, -1)).toBe(148);
    expect(stageMultiply(222, -2)).toBe(111);
    expect(stageMultiply(100, 1)).toBe(150);
  });

  it("chains stages before items, as the engine does", () => {
    // -1 stage then Scarf: floor(200/1.5)=133, then 133*1.5=199 — not 200.
    expect(effectiveSpeed(200, { stage: -1, choiceScarf: true })).toBe(199);
  });
});

describe("spread labels", () => {
  it("lists only invested stats, in Showdown order", () => {
    expect(spreadLabel("Timid", { hp: 2, spa: 32, spe: 32 })).toBe(
      "Timid 2 HP / 32 SpA / 32 Spe",
    );
  });

  it("says so when there is no investment", () => {
    expect(spreadLabel("Serious", {})).toBe("Serious no EVs");
  });
});
