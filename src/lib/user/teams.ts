import { and, desc, eq } from "drizzle-orm";
import { database } from "@/db/client";
import {
  competitiveDatasets,
  formats,
  generatedTeams,
  recommendationScores,
  validationResults,
} from "@/db/schema";
import type { GeneratedVgcTeam } from "@/lib/recommendations/vgc-generator";
import type { Preferences } from "@/types/domain";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SavedTeamSummary = {
  id: string;
  formatId: string;
  datasetId: string;
  anchorPokemonId: string;
  mode: string;
  score: number;
  confidence: number;
  generatorVersion: string;
  name: string | null;
  notes: string | null;
  preferences: Record<string, unknown> | null;
  parentTeamId: string | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  team: Record<string, unknown>[];
};

/** The columns every saved-team read projects, kept in one place. */
const summaryColumns = {
  id: generatedTeams.id,
  formatId: generatedTeams.formatId,
  datasetId: generatedTeams.datasetId,
  anchorPokemonId: generatedTeams.anchorPokemonId,
  mode: generatedTeams.mode,
  score: generatedTeams.score,
  confidence: generatedTeams.confidence,
  generatorVersion: generatedTeams.generatorVersion,
  name: generatedTeams.name,
  notes: generatedTeams.notes,
  preferences: generatedTeams.preferences,
  parentTeamId: generatedTeams.parentTeamId,
  version: generatedTeams.version,
  createdAt: generatedTeams.createdAt,
  updatedAt: generatedTeams.updatedAt,
  team: generatedTeams.team,
} as const;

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
export type SaveTeamOptions = {
  /**
   * The preferences the team was generated under. Stored so its playbook can be
   * regenerated later: the generator result does not carry them, and without
   * this a saved team could only ever be re-explained under today's settings.
   */
  preferences?: Preferences;
  name?: string;
  notes?: string;
  /** Set when saving a new version of an existing team. */
  parentTeamId?: string;
  version?: number;
};

export function buildGeneratedTeamRecord(
  userId: string,
  result: GeneratedVgcTeam,
  rulesHash: string,
  options: SaveTeamOptions = {},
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
      preferences: options.preferences ? { ...options.preferences } : undefined,
      name: options.name,
      notes: options.notes,
      parentTeamId: options.parentTeamId,
      version: options.version ?? 1,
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
  options: SaveTeamOptions = {},
): Promise<string> {
  const record = buildGeneratedTeamRecord(userId, result, rulesHash, options);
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

/**
 * The locker list. Only the newest version of each lineage is listed, so saving
 * a revision updates an entry rather than adding a near-duplicate. Older versions
 * stay reachable from the team's own page.
 */
export async function listGeneratedTeams(
  userId: string,
): Promise<SavedTeamSummary[]> {
  const rows = await database()
    .select(summaryColumns)
    .from(generatedTeams)
    .where(
      and(
        eq(generatedTeams.userId, userId),
        eq(generatedTeams.archived, false),
      ),
    )
    .orderBy(desc(generatedTeams.createdAt));
  // Roll each lineage up to its latest version. Done in code rather than SQL
  // because a lineage is a chain and the set is per-user small.
  const latestByRoot = new Map<string, SavedTeamSummary>();
  const byId = new Map(rows.map((row) => [row.id, row]));
  const rootOf = (row: SavedTeamSummary): string => {
    let current = row;
    const seen = new Set<string>([current.id]);
    while (current.parentTeamId) {
      const parent = byId.get(current.parentTeamId);
      // Stop on a missing or cyclic parent rather than looping forever.
      if (!parent || seen.has(parent.id)) break;
      seen.add(parent.id);
      current = parent;
    }
    return current.id;
  };
  for (const row of rows) {
    const root = rootOf(row);
    const existing = latestByRoot.get(root);
    if (!existing || row.version > existing.version)
      latestByRoot.set(root, row);
  }
  return [...latestByRoot.values()].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
}

/** Scoped by user id as well as team id, so a guessed uuid returns nothing. */
export async function getGeneratedTeam(
  userId: string,
  teamId: string,
): Promise<SavedTeamSummary | undefined> {
  if (!UUID.test(teamId)) return undefined;
  const [row] = await database()
    .select(summaryColumns)
    .from(generatedTeams)
    .where(
      and(eq(generatedTeams.id, teamId), eq(generatedTeams.userId, userId)),
    )
    .limit(1);
  return row;
}

export type TeamMemberScore = {
  pokemonId: string;
  score: number;
  breakdown: Record<string, number>;
  reasons: string[];
};

export type TeamValidationSnapshot = {
  validator: string;
  valid: boolean;
  issues: Record<string, unknown>[];
  rulesHash: string;
  validatedAt: Date;
};

export type TeamDetail = {
  team: SavedTeamSummary;
  scores: TeamMemberScore[];
  validation?: TeamValidationSnapshot;
  /** The dataset the team was generated from, including whether it is still current. */
  dataset?: {
    id: string;
    month: string;
    ratingCutoff: number;
    sampleSize: number;
    status: string;
    importedAt: Date;
  };
  versions: {
    id: string;
    version: number;
    name: string | null;
    score: number;
    confidence: number;
    createdAt: Date;
  }[];
};

/**
 * Everything persisted about one saved team.
 *
 * `recommendation_scores` and `validation_results` have been written on every
 * save since Phase 1 and read by nothing; this is what finally surfaces them, so
 * "why this team" is answered from the record rather than recomputed.
 */
export async function getTeamDetail(
  userId: string,
  teamId: string,
): Promise<TeamDetail | undefined> {
  const team = await getGeneratedTeam(userId, teamId);
  if (!team) return undefined;
  const db = database();
  const [scores, validation, dataset, versions] = await Promise.all([
    db
      .select({
        pokemonId: recommendationScores.pokemonId,
        score: recommendationScores.score,
        breakdown: recommendationScores.breakdown,
        reasons: recommendationScores.reasons,
      })
      .from(recommendationScores)
      .where(eq(recommendationScores.teamId, teamId))
      .orderBy(desc(recommendationScores.score)),
    db
      .select({
        validator: validationResults.validator,
        valid: validationResults.valid,
        issues: validationResults.issues,
        rulesHash: validationResults.rulesHash,
        validatedAt: validationResults.validatedAt,
      })
      .from(validationResults)
      .where(eq(validationResults.teamId, teamId))
      .orderBy(desc(validationResults.validatedAt))
      .limit(1),
    db
      .select({
        id: competitiveDatasets.id,
        month: competitiveDatasets.month,
        ratingCutoff: competitiveDatasets.ratingCutoff,
        sampleSize: competitiveDatasets.sampleSize,
        status: competitiveDatasets.status,
        importedAt: competitiveDatasets.importedAt,
      })
      .from(competitiveDatasets)
      .where(eq(competitiveDatasets.id, team.datasetId))
      .limit(1),
    listTeamVersions(userId, teamId),
  ]);
  return {
    team,
    scores,
    validation: validation[0],
    dataset: dataset[0],
    versions,
  };
}

/**
 * Every version in this team's lineage, oldest first.
 *
 * Walks up to the root then collects descendants, so asking any version for its
 * history returns the same list.
 */
export async function listTeamVersions(
  userId: string,
  teamId: string,
): Promise<TeamDetail["versions"]> {
  if (!UUID.test(teamId)) return [];
  const rows = await database()
    .select({
      id: generatedTeams.id,
      parentTeamId: generatedTeams.parentTeamId,
      version: generatedTeams.version,
      name: generatedTeams.name,
      score: generatedTeams.score,
      confidence: generatedTeams.confidence,
      createdAt: generatedTeams.createdAt,
    })
    .from(generatedTeams)
    .where(eq(generatedTeams.userId, userId));
  const byId = new Map(rows.map((row) => [row.id, row]));
  const start = byId.get(teamId);
  if (!start) return [];
  let root = start;
  const climbed = new Set<string>([root.id]);
  while (root.parentTeamId) {
    const parent = byId.get(root.parentTeamId);
    if (!parent || climbed.has(parent.id)) break;
    climbed.add(parent.id);
    root = parent;
  }
  const lineage = [root];
  const queue = [root.id];
  while (queue.length) {
    const parentId = queue.shift()!;
    for (const row of rows) {
      if (row.parentTeamId !== parentId || lineage.some((e) => e.id === row.id))
        continue;
      lineage.push(row);
      queue.push(row.id);
    }
  }
  return lineage
    .sort(
      (a, b) =>
        a.version - b.version || a.createdAt.getTime() - b.createdAt.getTime(),
    )
    .map(({ id, version, name, score, confidence, createdAt }) => ({
      id,
      version,
      name,
      score,
      confidence,
      createdAt,
    }));
}

/**
 * Renames or re-annotates a team. Returns false when the team does not exist or
 * belongs to someone else, matching how deletes report the same condition.
 */
export async function updateGeneratedTeam(
  userId: string,
  teamId: string,
  changes: { name?: string | null; notes?: string | null; archived?: boolean },
): Promise<boolean> {
  if (!UUID.test(teamId)) return false;
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (changes.name !== undefined) patch.name = changes.name;
  if (changes.notes !== undefined) patch.notes = changes.notes;
  if (changes.archived !== undefined) patch.archived = changes.archived;
  const updated = await database()
    .update(generatedTeams)
    .set(patch)
    .where(
      and(eq(generatedTeams.id, teamId), eq(generatedTeams.userId, userId)),
    )
    .returning({ id: generatedTeams.id });
  return updated.length > 0;
}

/**
 * Saves a revision of an existing team as a new row in the same lineage.
 *
 * A new row rather than an update because invariant 8 requires a saved team to
 * stay reproducible: the old version keeps its own score breakdown, its own
 * validation snapshot, and the dataset it was actually built from.
 */
export async function saveTeamVersion(
  userId: string,
  parentTeamId: string,
  result: GeneratedVgcTeam,
  rulesHash: string,
  options: Omit<SaveTeamOptions, "parentTeamId" | "version"> = {},
): Promise<{ id: string; version: number } | undefined> {
  const parent = await getGeneratedTeam(userId, parentTeamId);
  if (!parent) return undefined;
  const versions = await listTeamVersions(userId, parentTeamId);
  const nextVersion =
    Math.max(parent.version, ...versions.map((entry) => entry.version)) + 1;
  const id = await saveGeneratedTeam(userId, result, rulesHash, {
    ...options,
    name: options.name ?? parent.name ?? undefined,
    notes: options.notes ?? parent.notes ?? undefined,
    parentTeamId,
    version: nextVersion,
  });
  return { id, version: nextVersion };
}

export { teamLabel } from "./labels";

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
