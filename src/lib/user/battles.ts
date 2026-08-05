import { and, desc, eq, isNull, or } from "drizzle-orm";
import { database } from "@/db/client";
import { battles, drillAttempts, scenarios } from "@/db/schema";
import type { AiLevel, BattleMember } from "@/lib/arena/types";
import type { OpponentSource } from "@/lib/arena/opponents";

/**
 * Per-user arena persistence.
 *
 * Follows the same rules as `teams.ts`: `userId` is always an explicit first
 * argument, single-row reads filter on both id and user id so another user's
 * battle reads as missing rather than forbidden, and nothing here touches cookies.
 *
 * A battle row stores *inputs only* — format, seed, both teams, and the ordered
 * choice list. The log, the field, and the current request are always derived by
 * replaying, which is what keeps a battle resumable and reviewable.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type BattleStatus = "active" | "won" | "lost" | "tied" | "abandoned";

export type StoredBattle = {
  id: string;
  formatId: string;
  datasetId: string;
  teamId: string | null;
  mode: string;
  seed: string;
  playerTeam: BattleMember[];
  opponentTeam: BattleMember[];
  opponentLabel: string;
  opponentSource: string;
  aiLevel: AiLevel;
  choices: string[];
  status: BattleStatus;
  turn: number;
  result: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const columns = {
  id: battles.id,
  formatId: battles.formatId,
  datasetId: battles.datasetId,
  teamId: battles.teamId,
  mode: battles.mode,
  seed: battles.seed,
  playerTeam: battles.playerTeam,
  opponentTeam: battles.opponentTeam,
  opponentLabel: battles.opponentLabel,
  opponentSource: battles.opponentSource,
  aiLevel: battles.aiLevel,
  choices: battles.choices,
  status: battles.status,
  turn: battles.turn,
  result: battles.result,
  createdAt: battles.createdAt,
  updatedAt: battles.updatedAt,
} as const;

const toStored = (row: {
  [K in keyof typeof columns]: unknown;
}): StoredBattle =>
  ({
    ...row,
    playerTeam: row.playerTeam as BattleMember[],
    opponentTeam: row.opponentTeam as BattleMember[],
    choices: row.choices as string[],
    aiLevel: row.aiLevel as AiLevel,
    status: row.status as BattleStatus,
  }) as StoredBattle;

export type CreateBattleInput = {
  formatId: string;
  datasetId: string;
  teamId?: string;
  seed: string;
  playerTeam: BattleMember[];
  opponentTeam: BattleMember[];
  opponentLabel: string;
  opponentSource: OpponentSource;
  aiLevel: AiLevel;
  mode?: string;
};

export async function createBattle(
  userId: string,
  input: CreateBattleInput,
): Promise<string> {
  const [row] = await database()
    .insert(battles)
    .values({
      userId,
      formatId: input.formatId,
      datasetId: input.datasetId,
      teamId: input.teamId,
      mode: input.mode ?? "battle",
      seed: input.seed,
      playerTeam: input.playerTeam as unknown as Record<string, unknown>[],
      opponentTeam: input.opponentTeam as unknown as Record<string, unknown>[],
      opponentLabel: input.opponentLabel,
      opponentSource: input.opponentSource,
      aiLevel: input.aiLevel,
      choices: [],
      status: "active",
      turn: 0,
    })
    .returning({ id: battles.id });
  return row.id;
}

/** Scoped by user id as well as battle id, so a guessed uuid returns nothing. */
export async function getBattle(
  userId: string,
  battleId: string,
): Promise<StoredBattle | undefined> {
  if (!UUID.test(battleId)) return undefined;
  const [row] = await database()
    .select(columns)
    .from(battles)
    .where(and(eq(battles.id, battleId), eq(battles.userId, userId)))
    .limit(1);
  return row ? toStored(row) : undefined;
}

/**
 * Replaces the whole choice list rather than appending.
 *
 * The caller has just replayed the battle and knows the exact accepted history,
 * so writing that list is both simpler and safer than an append that could drift
 * from what the engine actually accepted.
 */
export async function updateBattleProgress(
  userId: string,
  battleId: string,
  update: {
    choices: string[];
    turn: number;
    status: BattleStatus;
    result?: string | null;
  },
): Promise<boolean> {
  if (!UUID.test(battleId)) return false;
  const updated = await database()
    .update(battles)
    .set({
      choices: update.choices,
      turn: update.turn,
      status: update.status,
      result: update.result ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(battles.id, battleId), eq(battles.userId, userId)))
    .returning({ id: battles.id });
  return updated.length > 0;
}

export type BattleSummary = {
  id: string;
  opponentLabel: string;
  aiLevel: AiLevel;
  status: BattleStatus;
  turn: number;
  result: string | null;
  createdAt: Date;
};

export async function listBattles(
  userId: string,
  limit = 20,
): Promise<BattleSummary[]> {
  const rows = await database()
    .select({
      id: battles.id,
      opponentLabel: battles.opponentLabel,
      aiLevel: battles.aiLevel,
      status: battles.status,
      turn: battles.turn,
      result: battles.result,
      createdAt: battles.createdAt,
    })
    .from(battles)
    .where(eq(battles.userId, userId))
    .orderBy(desc(battles.createdAt))
    .limit(limit);
  return rows as BattleSummary[];
}

export async function deleteBattle(
  userId: string,
  battleId: string,
): Promise<boolean> {
  if (!UUID.test(battleId)) return false;
  const deleted = await database()
    .delete(battles)
    .where(and(eq(battles.id, battleId), eq(battles.userId, userId)))
    .returning({ id: battles.id });
  return deleted.length > 0;
}

/* -------------------------------------------------------------------------- */
/* Scenarios                                                                  */
/* -------------------------------------------------------------------------- */

export type StoredScenario = {
  id: string;
  userId: string | null;
  sourceBattleId: string | null;
  datasetId: string;
  turn: number;
  label: string;
  difficulty: string;
  spec: Record<string, unknown>;
  createdAt: Date;
};

export type CreateScenarioInput = {
  datasetId: string;
  sourceBattleId?: string;
  turn: number;
  label: string;
  difficulty: string;
  spec: Record<string, unknown>;
};

export async function createScenario(
  userId: string,
  input: CreateScenarioInput,
): Promise<string> {
  const [row] = await database()
    .insert(scenarios)
    .values({
      userId,
      sourceBattleId: input.sourceBattleId,
      datasetId: input.datasetId,
      turn: input.turn,
      label: input.label,
      difficulty: input.difficulty,
      spec: input.spec,
    })
    .returning({ id: scenarios.id });
  return row.id;
}

/**
 * Puzzles this user can attempt: their own, plus any with no owner.
 *
 * Ownerless rows are the generated library — shared rather than duplicated per
 * account, which is why `scenarios.userId` is nullable.
 */
export async function listScenarios(
  userId: string,
  datasetId: string,
  limit = 30,
): Promise<StoredScenario[]> {
  const rows = await database()
    .select()
    .from(scenarios)
    .where(
      and(
        eq(scenarios.datasetId, datasetId),
        or(eq(scenarios.userId, userId), isNull(scenarios.userId)),
      ),
    )
    .orderBy(desc(scenarios.createdAt))
    .limit(limit);
  return rows as StoredScenario[];
}

export async function getScenario(
  userId: string,
  scenarioId: string,
): Promise<StoredScenario | undefined> {
  if (!UUID.test(scenarioId)) return undefined;
  const [row] = await database()
    .select()
    .from(scenarios)
    .where(
      and(
        eq(scenarios.id, scenarioId),
        or(eq(scenarios.userId, userId), isNull(scenarios.userId)),
      ),
    )
    .limit(1);
  return row as StoredScenario | undefined;
}

/* -------------------------------------------------------------------------- */
/* Drill attempts                                                             */
/* -------------------------------------------------------------------------- */

export type RecordAttemptInput = {
  kind: "bring-four" | "lead-pair" | "scenario" | "turn-review";
  datasetId: string;
  battleId?: string;
  scenarioId?: string;
  prompt: Record<string, unknown>;
  answer: Record<string, unknown>;
  score: number;
  feedback: Record<string, unknown>[];
};

/**
 * Records one graded answer. This table is the substrate the roadmap's Phase 3
 * results log builds on, so it keeps the prompt beside the answer rather than
 * only the score.
 */
export async function recordAttempt(
  userId: string,
  input: RecordAttemptInput,
): Promise<string> {
  const [row] = await database()
    .insert(drillAttempts)
    .values({
      userId,
      kind: input.kind,
      datasetId: input.datasetId,
      battleId: input.battleId,
      scenarioId: input.scenarioId,
      prompt: input.prompt,
      answer: input.answer,
      score: input.score,
      feedback: input.feedback,
    })
    .returning({ id: drillAttempts.id });
  return row.id;
}

export type AttemptSummary = {
  id: string;
  kind: string;
  score: number;
  createdAt: Date;
};

export async function listAttempts(
  userId: string,
  limit = 20,
): Promise<AttemptSummary[]> {
  const rows = await database()
    .select({
      id: drillAttempts.id,
      kind: drillAttempts.kind,
      score: drillAttempts.score,
      createdAt: drillAttempts.createdAt,
    })
    .from(drillAttempts)
    .where(eq(drillAttempts.userId, userId))
    .orderBy(desc(drillAttempts.createdAt))
    .limit(limit);
  return rows;
}
