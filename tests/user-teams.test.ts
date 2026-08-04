import { describe, expect, it } from "vitest";
import { fallbackFormat } from "@/data/formats";
import { fallbackSnapshot } from "@/lib/competitive/snapshot";
import {
  GENERATOR_VERSION,
  generateVgcTeam,
  type GeneratedVgcTeam,
} from "@/lib/recommendations/vgc-generator";
import { buildGeneratedTeamRecord, isPersistable } from "@/lib/user/teams";
import { preferencesSchema } from "@/lib/user/preferences";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const DATASET_ID = "22222222-2222-4222-8222-222222222222";
const RULES_HASH = "a".repeat(64);

const generated = () =>
  generateVgcTeam(
    { pokemon: "garchomp", format: fallbackFormat.id, mode: "balanced" },
    fallbackSnapshot,
  );

/** The same team as if it had come from a real imported dataset. */
const persistable = (): GeneratedVgcTeam => {
  const result = generated();
  return {
    ...result,
    dataSource: {
      ...result.dataSource,
      datasetId: DATASET_ID,
      source: "smogon-chaos",
    },
  };
};

describe("generator output required for persistence", () => {
  it("stamps a generator version, anchor id, and team score", () => {
    const result = generated();
    expect(result.generatorVersion).toBe(GENERATOR_VERSION);
    expect(result.anchorPokemonId).toBe("garchomp");
    expect(Number.isFinite(result.score)).toBe(true);
    expect(result.dataSource.datasetId).toBeTruthy();
  });
});

describe("isPersistable", () => {
  it("refuses the offline fallback snapshot, whose dataset id is not a uuid", () => {
    const result = generated();
    expect(result.dataSource.source).toBe("fallback");
    expect(isPersistable(result)).toBe(false);
  });

  it("accepts a real dataset uuid", () => {
    expect(isPersistable(persistable())).toBe(true);
  });

  it("refuses a uuid that is still labelled fallback", () => {
    const result = persistable();
    expect(
      isPersistable({
        ...result,
        dataSource: { ...result.dataSource, source: "fallback" },
      }),
    ).toBe(false);
  });
});

describe("buildGeneratedTeamRecord", () => {
  it("throws rather than writing a row that would violate the dataset foreign key", () => {
    expect(() =>
      buildGeneratedTeamRecord(USER_ID, generated(), RULES_HASH),
    ).toThrow(/verified competitive dataset/i);
  });

  it("fills every non-nullable generated_teams column", () => {
    const record = buildGeneratedTeamRecord(USER_ID, persistable(), RULES_HASH);
    for (const column of [
      "userId",
      "formatId",
      "datasetId",
      "anchorPokemonId",
      "mode",
      "team",
      "score",
      "confidence",
      "generatorVersion",
    ] as const)
      expect(record.team[column]).not.toBeUndefined();
    expect(record.team.userId).toBe(USER_ID);
    expect(record.team.datasetId).toBe(DATASET_ID);
    expect(record.team.generatorVersion).toBe(GENERATOR_VERSION);
    expect(record.team.team).toHaveLength(6);
    expect(record.team.team[0]).toMatchObject({ speciesId: "garchomp" });
  });

  it("keeps recommendation scores unique per pokemon for the composite key", () => {
    const record = buildGeneratedTeamRecord(USER_ID, persistable(), RULES_HASH);
    const ids = record.scores.map((score) => score.pokemonId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const score of record.scores) {
      expect(Object.keys(score.breakdown).length).toBeGreaterThan(0);
      expect(score.reasons.length).toBeGreaterThan(0);
    }
  });

  it("captures the validation snapshot against the format rules hash", () => {
    const result = persistable();
    const clean = buildGeneratedTeamRecord(USER_ID, result, RULES_HASH);
    expect(clean.validation).toMatchObject({
      validator: "showdown",
      valid: result.debug.validation.length === 0,
      rulesHash: RULES_HASH,
    });
    const failing = buildGeneratedTeamRecord(
      USER_ID,
      {
        ...result,
        debug: { ...result.debug, validation: ["Illegal item."] },
      },
      RULES_HASH,
    );
    expect(failing.validation.valid).toBe(false);
    expect(failing.validation.issues).toEqual([{ message: "Illegal item." }]);
  });
});

describe("stored preferences", () => {
  it("accepts the builder defaults and rejects unknown values", () => {
    expect(
      preferencesSchema.safeParse({
        playstyle: "No preference",
        speedMode: "Automatic",
        risk: "Consistent",
      }).success,
    ).toBe(true);
    expect(
      preferencesSchema.safeParse({
        playstyle: "Whatever",
        speedMode: "Automatic",
        risk: "Consistent",
      }).success,
    ).toBe(false);
  });
});
