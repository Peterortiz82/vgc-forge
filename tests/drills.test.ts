// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  buildMatchupMatrix,
  scoreBringFour,
  scoreLeadPair,
  type DrillContext,
} from "@/lib/arena/drills";
import type { CompetitiveSnapshot } from "@/lib/competitive/models";
import {
  FORMAT_ID,
  GARCHOMP,
  INCINEROAR,
  KINGAMBIT,
  SINISTCHA,
  TORKOAL,
  WHIMSICOTT,
  profileFor,
} from "./helpers/arena";

/**
 * The preview drill has one rule it must never break: it may reason about the
 * matchup in front of you, but it may not claim to know what opponents actually
 * bring. Chaos data is team-level, which is why the generator hard-codes
 * `commonBringFours: []` — so every finding here is labelled `derived` except the
 * checks-and-counters signal, which really is observed encounter evidence.
 */

const MY_TEAM = [KINGAMBIT, WHIMSICOTT, INCINEROAR, GARCHOMP];
const THEIR_TEAM = [TORKOAL, SINISTCHA, GARCHOMP, INCINEROAR];

const usage = (speciesId: string, share: number, counters: string[] = []) => ({
  speciesId,
  usage: { speciesId, usage: share, rawCount: Math.round(share * 1000) },
  abilities: [],
  items: [],
  moves: [],
  teraTypes: [],
  natures: [],
  spreads: [],
  checksAndCounters: counters.map((name) => ({ name, usage: 0.1 })),
  roles: [],
});

const snapshot: CompetitiveSnapshot = {
  schemaVersion: 1,
  datasets: [],
  profiles: [
    profileFor(
      "kingambit",
      "Kingambit",
      { hp: 100, atk: 135, def: 120, spa: 60, spd: 85, spe: 50 },
      ["Dark", "Steel"],
      ["Physical attacker"],
    ),
    profileFor(
      "whimsicott",
      "Whimsicott",
      { hp: 60, atk: 67, def: 85, spa: 77, spd: 75, spe: 116 },
      ["Grass", "Fairy"],
      ["Tailwind setter", "Speed-control support"],
    ),
    profileFor(
      "incineroar",
      "Incineroar",
      { hp: 95, atk: 115, def: 90, spa: 80, spd: 90, spe: 60 },
      ["Fire", "Dark"],
      ["Fake Out", "Intimidate"],
    ),
    profileFor(
      "garchomp",
      "Garchomp",
      { hp: 108, atk: 130, def: 95, spa: 80, spd: 85, spe: 102 },
      ["Dragon", "Ground"],
      ["Physical attacker"],
    ),
    profileFor(
      "torkoal",
      "Torkoal",
      { hp: 70, atk: 85, def: 140, spa: 85, spd: 70, spe: 20 },
      ["Fire"],
      ["Weather setter"],
    ),
    profileFor(
      "sinistcha",
      "Sinistcha",
      { hp: 71, atk: 60, def: 106, spa: 121, spd: 80, spe: 70 },
      ["Grass", "Ghost"],
      ["Redirection"],
    ),
  ],
  sets: [],
  species: [
    usage("torkoal", 0.4, ["Kingambit", "Garchomp"]),
    usage("sinistcha", 0.3, ["Kingambit"]),
    usage("garchomp", 0.2),
    usage("incineroar", 0.1),
  ],
  teammates: [],
  metaThreats: [],
};

const context: DrillContext = {
  formatId: FORMAT_ID,
  snapshot,
  myTeam: MY_TEAM,
  theirTeam: THEIR_TEAM,
  matrix: buildMatchupMatrix(FORMAT_ID, MY_TEAM, THEIR_TEAM),
};

describe("matchup matrix", () => {
  it("fills both directions for every pairing", () => {
    for (const mine of MY_TEAM)
      for (const theirs of THEIR_TEAM) {
        expect(context.matrix.mine[mine.speciesId]).toHaveProperty(
          theirs.speciesId,
        );
        expect(context.matrix.theirs[theirs.speciesId]).toHaveProperty(
          mine.speciesId,
        );
      }
  });

  it("records damage as a share of health", () => {
    const value = context.matrix.mine.kingambit.sinistcha;
    expect(value).toBeGreaterThan(0);
    // Anything above ~2.0 would mean the share is not normalised.
    expect(value).toBeLessThan(3);
  });
});

describe("bring-four grading", () => {
  const picked = MY_TEAM.map((member) => member.speciesId);
  const score = scoreBringFour(context, picked);

  it("scores out of 100 with every point traceable to a finding", () => {
    expect(score.maxScore).toBe(100);
    expect(score.score).toBeGreaterThan(0);
    const total = score.findings.reduce(
      (sum, finding) => sum + finding.points,
      0,
    );
    expect(score.score).toBe(Math.max(0, Math.min(100, total)));
  });

  it("labels everything as derived except real encounter evidence", () => {
    const observed = score.findings.filter(
      (finding) => finding.evidence === "observed",
    );
    expect(observed).toHaveLength(1);
    expect(observed[0].label).toMatch(/ladder/);
    expect(
      score.findings.every((finding) =>
        ["derived", "observed"].includes(finding.evidence),
      ),
    ).toBe(true);
  });

  it("never claims to know an observed bring rate", () => {
    const text = JSON.stringify(score);
    expect(text).not.toMatch(/bring rate|% bring|commonly brought/i);
    expect(score.caveat).toMatch(/team-level usage/);
  });

  it("credits speed control it can actually see", () => {
    const finding = score.findings.find((entry) =>
      entry.label.startsWith("Speed control"),
    );
    expect(finding?.verdict).toBe("good");
    expect(finding?.label).toContain("Whimsicott");
  });

  it("refuses an answer of the wrong size", () => {
    const short = scoreBringFour(context, picked.slice(0, 2));
    expect(short.score).toBe(0);
    expect(short.headline).toMatch(/Pick exactly 4/);
  });
});

describe("lead grading", () => {
  const picked = MY_TEAM.map((member) => member.speciesId);

  it("rewards a lead that survives and brings tempo", () => {
    const score = scoreLeadPair(context, picked, ["whimsicott", "incineroar"]);
    expect(score.score).toBeGreaterThan(0);
    const tempo = score.findings.find((finding) =>
      finding.label.includes("tempo"),
    );
    expect(tempo?.verdict).toBe("good");
  });

  it("requires the leads to be among the four brought", () => {
    const score = scoreLeadPair(
      context,
      ["kingambit", "whimsicott"],
      ["torkoal", "sinistcha"],
    );
    expect(score.score).toBe(0);
    expect(score.headline).toMatch(/from the four you brought/);
  });

  it("reports the speed race with real numbers", () => {
    const score = scoreLeadPair(context, picked, ["whimsicott", "kingambit"]);
    const speed = score.findings.find((finding) =>
      finding.label.includes("move first"),
    );
    expect(speed?.detail).toMatch(/reaches \d+/);
  });
});
