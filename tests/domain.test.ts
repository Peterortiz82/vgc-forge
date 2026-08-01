import { describe, expect, it } from "vitest";
import { effectiveness, typeMultiplier } from "@/lib/pokemon/type-chart";
import { analyzeTeam } from "@/lib/recommendations/analyze-team";
import {
  generateTeam,
  tryAnotherTeam,
} from "@/lib/recommendations/generate-team";
import { validateTeam } from "@/lib/validation/validate-team";
import { exportTeam, formatEvs } from "@/lib/export/showdown";
import { activeFormat } from "@/data/formats";
import { profileById, setById } from "@/data/seed";
import { Preferences, TeamSlot } from "@/types/domain";

const prefs: Preferences = {
  playstyle: "Balance",
  speedMode: "Automatic",
  risk: "Consistent",
};
const slot = (
  speciesId: string,
  origin: TeamSlot["origin"] = "selected",
): TeamSlot => ({
  speciesId,
  origin,
  locked: origin === "selected",
  set: setById[profileById[speciesId].setTemplateIds[0]],
});

describe("VGC Forge domain logic", () => {
  it("calculates single and dual type effectiveness", () => {
    expect(effectiveness("Water", "Fire")).toBe(2);
    expect(typeMultiplier("Ice", ["Dragon", "Flying"])).toBe(4);
    expect(typeMultiplier("Electric", ["Ground", undefined])).toBe(0);
  });
  it("finds role gaps and team analysis", () => {
    const analysis = analyzeTeam([slot("flutter-mane")], prefs);
    expect(
      analysis.roleCoverage.find((x) => x.label === "Physical damage")?.status,
    ).toBe("missing");
    expect(analysis.missingRoles).toContain("Physical attacker");
  });
  it("completes from one and five selected Pokémon deterministically", () => {
    const one = generateTeam([slot("flutter-mane")], prefs);
    expect(one.slots).toHaveLength(6);
    expect(new Set(one.slots.map((x) => x.speciesId)).size).toBe(6);
    const five = generateTeam(
      ["flutter-mane", "incineroar", "rillaboom", "tornadus", "farigiraf"].map(
        (id) => slot(id),
      ),
      prefs,
    );
    expect(five.slots).toHaveLength(6);
    expect(five.slots.slice(0, 5).map((x) => x.speciesId)).toEqual([
      "flutter-mane",
      "incineroar",
      "rillaboom",
      "tornadus",
      "farigiraf",
    ]);
    expect(one.slots.map((x) => x.speciesId)).toEqual(
      generateTeam([slot("flutter-mane")], prefs).slots.map((x) => x.speciesId),
    );
  });
  it("preserves locked favorites and alternative generation changes the result", () => {
    const selected = [slot("flutter-mane"), slot("incineroar")];
    const first = generateTeam(selected, prefs);
    const next = tryAnotherTeam(
      selected,
      prefs,
      first.slots.map((x) => x.speciesId),
      0,
    );
    expect(next.slots.slice(0, 2).map((x) => x.speciesId)).toEqual([
      "flutter-mane",
      "incineroar",
    ]);
    expect(next.slots.map((x) => x.speciesId)).not.toEqual(
      first.slots.map((x) => x.speciesId),
    );
  });
  it("enforces species and item clauses and EV rules", () => {
    const duplicate = [slot("flutter-mane"), slot("flutter-mane")];
    expect(
      validateTeam(duplicate, activeFormat).some(
        (x) => x.code === "SPECIES_CLAUSE",
      ),
    ).toBe(true);
    const bad = slot("incineroar");
    bad.set.evs.hp = 300;
    expect(
      validateTeam([bad], activeFormat).some((x) => x.code === "EV_LIMIT"),
    ).toBe(true);
    expect(
      formatEvs({ hp: 252, atk: 0, def: 4, spa: 0, spd: 0, spe: 252 }),
    ).toBe("252 HP / 4 Def / 252 Spe");
  });
  it("exports a Showdown-compatible set", () => {
    const text = exportTeam([slot("flutter-mane")]);
    expect(text).toContain("Flutter Mane @ Focus Sash");
    expect(text).toContain("Tera Type: Ghost");
    expect(text).toContain("- Moonblast");
  });
});
