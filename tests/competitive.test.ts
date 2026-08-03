import { describe, expect, it } from "vitest";
import { fallbackFormat } from "@/data/formats";
import { profiles } from "@/data/seed";
import { normalizeChaos } from "@/lib/competitive/importer";
import { inferRoles } from "@/lib/competitive/roles";
import { fallbackSnapshot } from "@/lib/competitive/snapshot";
import { selectPreferredDataset } from "@/lib/competitive/snapshot";
import { generateVgcTeam } from "@/lib/recommendations/vgc-generator";
import { validateTeam } from "@/lib/validation/validate-team";

const dataset = {
  id: "fixture-2026-07-1760",
  format: fallbackFormat,
  month: "2026-07",
  ratingCutoff: 1760,
  sampleSize: 1000,
  source: "smogon-chaos" as const,
  importedAt: "2026-08-01T00:00:00.000Z",
  status: "ready" as const,
};

describe("competitive snapshot pipeline", () => {
  it("derives selected-set roles from both display names and Showdown IDs", () => {
    expect(
      inferRoles(
        profiles[0],
        [
          { name: "electroweb", usage: 1 },
          { name: "voltswitch", usage: 1 },
          { name: "willowisp", usage: 1 },
        ],
        [],
      ),
    ).toEqual(
      expect.arrayContaining([
        "Icy Wind / Electroweb",
        "Pivoting",
        "Status disruption",
      ]),
    );
  });

  it("normalizes chaos data, preserves sample context, and smooths teammate lift", () => {
    const snapshot = normalizeChaos(
      {
        data: {
          Garchomp: {
            "Raw count": 100,
            usage: 0.1,
            Abilities: { "Rough Skin": 100 },
            Items: { "Clear Amulet": 90 },
            Moves: {
              Earthquake: 90,
              Protect: 80,
              "Dragon Claw": 70,
              "Swords Dance": 60,
            },
            "Tera Types": { Fire: 80 },
            Spreads: { "Jolly:0/252/0/0/4/252": 60 },
            Teammates: { Incineroar: 70 },
          },
          Incineroar: {
            "Raw count": 500,
            usage: 0.5,
            Abilities: { Intimidate: 500 },
            Items: { "Safety Goggles": 400 },
            Moves: {
              "Fake Out": 400,
              "Parting Shot": 300,
              "Flare Blitz": 300,
              Protect: 300,
            },
          },
        },
      },
      dataset,
      profiles,
    );
    expect(snapshot.species).toHaveLength(2);
    expect(snapshot.teammates[0]).toMatchObject({
      speciesId: "garchomp",
      teammateId: "incineroar",
      sampleSize: 100,
    });
    expect(snapshot.teammates[0].lift).toBeGreaterThan(1);
  });

  it("is deterministic, keeps the favorite, and returns a final legal team", () => {
    const first = generateVgcTeam(
      { pokemon: "garchomp", format: fallbackFormat.id, mode: "balanced" },
      fallbackSnapshot,
    );
    const second = generateVgcTeam(
      { pokemon: "garchomp", format: fallbackFormat.id, mode: "balanced" },
      fallbackSnapshot,
    );
    expect(first.team.map((slot) => slot.speciesId)).toEqual(
      second.team.map((slot) => slot.speciesId),
    );
    expect(first.team[0].speciesId).toBe("garchomp");
    expect(first.team).toHaveLength(6);
    expect(validateTeam(first.team, fallbackFormat)).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ severity: "error" })]),
    );
    expect(first.confidence.label).toBe("Limited data");
  });

  it("changes the deterministic team when build preferences change", () => {
    const consistent = generateVgcTeam(
      {
        pokemon: "garchomp",
        format: fallbackFormat.id,
        preferences: {
          playstyle: "Balance",
          speedMode: "Automatic",
          risk: "Consistent",
        },
      },
      fallbackSnapshot,
    );
    const aggressive = generateVgcTeam(
      {
        pokemon: "garchomp",
        format: fallbackFormat.id,
        preferences: {
          playstyle: "Hyper offense",
          speedMode: "Fast",
          risk: "Aggressive",
        },
      },
      fallbackSnapshot,
    );
    expect(consistent.team[0].speciesId).toBe("garchomp");
    expect(aggressive.team[0].speciesId).toBe("garchomp");
    expect(consistent.team.map((slot) => slot.speciesId)).not.toEqual(
      aggressive.team.map((slot) => slot.speciesId),
    );
    expect(consistent.preferences).not.toEqual(aggressive.preferences);
  });

  it("rejects an anchor outside an explicit regulation allowlist", () => {
    const restricted = {
      ...fallbackSnapshot,
      datasets: [
        {
          ...fallbackSnapshot.datasets[0],
          format: {
            ...fallbackFormat,
            id: "fixture-reg",
            legalSpeciesIds: ["incineroar"],
          },
        },
      ],
    };
    expect(() =>
      generateVgcTeam(
        { pokemon: "garchomp", format: "fixture-reg" },
        restricted,
      ),
    ).toThrow("not legal");
  });

  it("does not report high confidence when the anchor has no observations", () => {
    const noAnchorEvidence = {
      ...fallbackSnapshot,
      datasets: [
        {
          ...fallbackSnapshot.datasets[0],
          status: "ready" as const,
          sampleSize: 20_000,
          format: { ...fallbackFormat, showdownFormatId: undefined },
        },
      ],
    };
    const result = generateVgcTeam(
      { pokemon: "garchomp", format: fallbackFormat.id },
      noAnchorEvidence,
    );
    expect(result.confidence.label).toBe("Experimental");
    expect(result.confidence.score).toBeLessThan(50);
  });

  it("prefers a sufficiently sampled high-rating dataset without favoring a tiny ladder", () => {
    const snapshot = {
      ...fallbackSnapshot,
      datasets: [
        {
          ...fallbackSnapshot.datasets[0],
          id: "latest-all",
          status: "ready" as const,
          month: "2026-07",
          ratingCutoff: 0,
          sampleSize: 10_000,
        },
        {
          ...fallbackSnapshot.datasets[0],
          id: "tiny-high",
          status: "ready" as const,
          month: "2026-07",
          ratingCutoff: 1760,
          sampleSize: 12,
        },
        {
          ...fallbackSnapshot.datasets[0],
          id: "sampled-high",
          status: "ready" as const,
          month: "2026-06",
          ratingCutoff: 1760,
          sampleSize: 900,
        },
      ],
    };
    expect(selectPreferredDataset(snapshot, fallbackFormat.id)?.id).toBe(
      "sampled-high",
    );
  });
});
