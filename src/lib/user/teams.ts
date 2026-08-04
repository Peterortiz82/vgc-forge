import { and, desc, eq } from "drizzle-orm";
import { database } from "@/db/client";
import {
  formats,
  generatedTeams,
  recommendationScores,
  validationResults,
} from "@/db/schema";
import type { GeneratedVgcTeam } from "@/lib/recommendations/vgc-generator";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SavedTeamSummary = {
  id: string;
  formatId: string;
  anchorPokemonId: string;
  mode: string;
  score: number;
  confidence: number;
  generatorVersion: string;
  createdAt: Date;
  team: Record<string, unknown>[];
};

export type GeneratedTeamRecord = {
  team: typeof generatedTeams.$inferInsert;
  /** teamId is filled in once the parent row exists. */
  scores: Omit<typeof recommendationScores.$inferInsert, "teamId">[];
  validation: Omit<typeof validationResults.$inferInsert, "teamId">;
};

/**
 * A generated team is only persistable when it came from a real imported
 * dataset. The offline fallback snapshot invents a dataset id (for example
 * "fallback-sandbox-2026-08") which is not a uuid and would violate the
 * generated_teams.dataset_id foreign key.
 */
export function isPersistable(result: GeneratedVgcTeam): boolean {
  return (
    result.dataSource.source !== "fallback" &&
    UUID.test(result.dataSource.datasetId)
  );
}

/**
 * Pure mapping from a generator result to the rows that represent it. Kept
 * separate from the insert so it can be unit tested without a database.
 */
export function buildGeneratedTeamRecord(
  userId: string,
  result: GeneratedVgcTeam,
  rulesHash: string,
): GeneratedTeamRecord {
  if (!isPersistable(result))
    throw new Error(
      "Only teams generated from a verified competitive dataset can be saved.",
    );
  const byPokemon = new Map(
    result.debug.candidates.map((candidate) => [candidate.pokemon, candidate]),
  );
  const seen = new Set<string>();
  const scores = result.team.flatMap((member) => {
    const candidate = byPokemon.get(member.speciesId);
    // recommendation_scores is keyed on (team_id, pokemon_id); the anchor has
    // no candidate score, and duplicates would break the composite key.
    if (!candidate || seen.has(member.speciesId)) return [];
    seen.add(member.speciesId);
    return [
      {
        pokemonId: member.speciesId,
        score: candidate.finalScore,
        breakdown: candidate.scores,
        reasons: [member.reason],
      },
    ];
  });
  return {
    team: {
      userId,
      formatId: result.format,
      datasetId: result.dataSource.datasetId,
      anchorPokemonId: result.anchorPokemonId,
      mode: result.mode,
      team: result.team.map((member) => ({
        speciesId: member.speciesId,
        set: member.set,
        origin: member.origin,
        isSelected: member.isSelected,
        roles: member.roles,
        primaryRole: member.primaryRole,
        reason: member.reason,
      })),
      score: result.score,
      confidence: result.confidence.score,
      generatorVersion: result.generatorVersion,
    },
    scores,
    validation: {
      validator: "showdown",
      valid: result.debug.validation.length === 0,
      issues: result.debug.validation.map((message) => ({ message })),
      rulesHash,
    },
  };
}

/**
 * The rules hash that a saved validation result is pinned to. It lives only in
 * the formats table, so it is read at save time rather than carried through the
 * generator.
 */
export async function loadRulesHash(
  formatId: string,
): Promise<string | undefined> {
  const [row] = await database()
    .select({ rulesHash: formats.rulesHash })
    .from(formats)
    .where(eq(formats.id, formatId))
    .limit(1);
  return row?.rulesHash;
}

/**
 * Persists a team with its score breakdown and validation snapshot in one
 * transaction, so a saved team is always complete enough to explain later.
 */
export async function saveGeneratedTeam(
  userId: string,
  result: GeneratedVgcTeam,
  rulesHash: string,
): Promise<string> {
  const record = buildGeneratedTeamRecord(userId, result, rulesHash);
  return database().transaction(async (tx) => {
    const [inserted] = await tx
      .insert(generatedTeams)
      .values(record.team)
      .returning({ id: generatedTeams.id });
    if (record.scores.length)
      await tx
        .insert(recommendationScores)
        .values(
          record.scores.map((score) => ({ ...score, teamId: inserted.id })),
        );
    await tx
      .insert(validationResults)
      .values({ ...record.validation, teamId: inserted.id });
    return inserted.id;
  });
}

export async function listGeneratedTeams(
  userId: string,
): Promise<SavedTeamSummary[]> {
  return database()
    .select({
      id: generatedTeams.id,
      formatId: generatedTeams.formatId,
      anchorPokemonId: generatedTeams.anchorPokemonId,
      mode: generatedTeams.mode,
      score: generatedTeams.score,
      confidence: generatedTeams.confidence,
      generatorVersion: generatedTeams.generatorVersion,
      createdAt: generatedTeams.createdAt,
      team: generatedTeams.team,
    })
    .from(generatedTeams)
    .where(eq(generatedTeams.userId, userId))
    .orderBy(desc(generatedTeams.createdAt));
}

/** Scoped by user id as well as team id, so a guessed uuid returns nothing. */
export async function getGeneratedTeam(
  userId: string,
  teamId: string,
): Promise<SavedTeamSummary | undefined> {
  if (!UUID.test(teamId)) return undefined;
  const [row] = await database()
    .select({
      id: generatedTeams.id,
      formatId: generatedTeams.formatId,
      anchorPokemonId: generatedTeams.anchorPokemonId,
      mode: generatedTeams.mode,
      score: generatedTeams.score,
      confidence: generatedTeams.confidence,
      generatorVersion: generatedTeams.generatorVersion,
      createdAt: generatedTeams.createdAt,
      team: generatedTeams.team,
    })
    .from(generatedTeams)
    .where(
      and(eq(generatedTeams.id, teamId), eq(generatedTeams.userId, userId)),
    )
    .limit(1);
  return row;
}

/** Returns false when the team does not exist or belongs to someone else. */
export async function deleteGeneratedTeam(
  userId: string,
  teamId: string,
): Promise<boolean> {
  if (!UUID.test(teamId)) return false;
  const deleted = await database()
    .delete(generatedTeams)
    .where(
      and(eq(generatedTeams.id, teamId), eq(generatedTeams.userId, userId)),
    )
    .returning({ id: generatedTeams.id });
  return deleted.length > 0;
}
