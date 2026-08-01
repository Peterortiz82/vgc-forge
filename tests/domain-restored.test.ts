import { describe, expect, it } from "vitest";

import { formatEvs } from "@/lib/export/showdown";
import { typeMultiplier } from "@/lib/pokemon/type-chart";

describe("domain utilities", () => {
  it("uses canonical type effectiveness", () => {
    expect(typeMultiplier("Fire", ["Grass"])).toBe(2);
    expect(typeMultiplier("Normal", ["Ghost"])).toBe(0);
  });

  it("formats non-zero EVs in Showdown order", () => {
    expect(formatEvs({ hp: 4, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 })).toBe(
      "4 HP / 252 SpA / 252 Spe",
    );
  });
});
