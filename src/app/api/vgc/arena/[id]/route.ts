import { z } from "zod";
import { loadSnapshotForDataset } from "@/lib/competitive/database-snapshot";
import {
  buildMatchupMatrix,
  scoreBringFour,
  scoreLeadPair,
  type DrillContext,
} from "@/lib/arena/drills";
import {
  advance,
  historyUpToTurn,
  specFor,
  viewAtTurn,
} from "@/lib/arena/session";
import { rankActions } from "@/lib/arena/policy";
import {
  deleteBattle,
  getBattle,
  recordAttempt,
  updateBattleProgress,
  createScenario,
} from "@/lib/user/battles";
import { requireUserApi } from "@/server/session";

/**
 * One battle: read it, act in it, or grade a drill against it.
 *
 * Mutations share a single POST with a discriminated `action`, because they are all
 * "advance this battle's stored state" and splitting them across four routes would
 * repeat the same load-scope-replay-save sequence four times.
 */

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const { id } = await params;
  const battle = await getBattle(auth.user.id, id);
  // Someone else's battle reads as missing rather than forbidden.
  if (!battle) return Response.json({ error: "Not found." }, { status: 404 });

  const turnParam = new URL(request.url).searchParams.get("turn");
  if (turnParam) {
    const turn = Number(turnParam);
    const view = Number.isFinite(turn) ? viewAtTurn(battle, turn) : undefined;
    if (!view)
      return Response.json({ error: "No such turn." }, { status: 404 });
    // Post-game review: the position plus what the coach would have played.
    return Response.json({
      view,
      turn,
      alternatives: rankActions(view, [], 6),
    });
  }

  const state = advance(battle);
  return Response.json({
    battle: {
      id: battle.id,
      opponentLabel: battle.opponentLabel,
      opponentSource: battle.opponentSource,
      aiLevel: battle.aiLevel,
      status: state.status,
      formatId: battle.formatId,
      playerTeam: battle.playerTeam,
      opponentTeam: battle.opponentTeam,
    },
    view: state.view,
    desynced: state.desynced,
  });
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("choice"),
    /** A raw Showdown command, e.g. "move 1 2, move 3" or "team 1234". */
    command: z.string().min(1).max(120),
  }),
  z.object({
    action: z.literal("drill"),
    picked: z.array(z.string().min(1).max(80)).min(2).max(6),
    leads: z
      .tuple([z.string().min(1).max(80), z.string().min(1).max(80)])
      .optional(),
  }),
  z.object({ action: z.literal("forfeit") }),
  z.object({
    action: z.literal("save-scenario"),
    turn: z.number().int().min(1).max(60),
    label: z.string().max(160).optional(),
  }),
]);

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const { id } = await params;
  const battle = await getBattle(auth.user.id, id);
  if (!battle) return Response.json({ error: "Not found." }, { status: 404 });
  const parsed = actionSchema.safeParse(
    await request.json().catch(() => undefined),
  );
  if (!parsed.success)
    return Response.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );

  if (parsed.data.action === "forfeit") {
    await updateBattleProgress(auth.user.id, id, {
      choices: battle.choices,
      turn: battle.turn,
      status: "abandoned",
      result: "Forfeited.",
    });
    return Response.json({ ok: true, status: "abandoned" });
  }

  if (parsed.data.action === "choice") {
    if (battle.status !== "active")
      return Response.json(
        { error: "This battle is already finished." },
        { status: 409 },
      );
    const state = advance(battle, parsed.data.command);
    if (state.desynced)
      return Response.json(
        {
          error:
            "That move was not legal in this position. The board has been refreshed.",
          view: state.view,
          desynced: state.desynced,
        },
        { status: 409 },
      );
    await updateBattleProgress(auth.user.id, id, {
      choices: state.choices,
      turn: state.turn,
      status: state.status,
      result: state.result,
    });
    return Response.json({
      view: state.view,
      status: state.status,
      result: state.result,
    });
  }

  if (parsed.data.action === "save-scenario") {
    const view = viewAtTurn(battle, parsed.data.turn);
    if (!view)
      return Response.json(
        { error: "That turn cannot be rebuilt as a puzzle." },
        { status: 409 },
      );
    // A puzzle stores the choices that lead to the position, not the position:
    // replay is deterministic, so a pointer is enough and cannot desynchronise.
    const upTo = historyUpToTurn(battle, parsed.data.turn);
    const ranked = rankActions(view, [], 4);
    const scenarioId = await createScenario(auth.user.id, {
      datasetId: battle.datasetId,
      sourceBattleId: battle.id,
      turn: parsed.data.turn,
      label:
        parsed.data.label ??
        `Turn ${parsed.data.turn} vs ${battle.opponentLabel}`,
      difficulty:
        ranked.length > 1 && ranked[0].value - ranked[1].value < 0.8
          ? "brutal"
          : "tricky",
      spec: {
        battle: specFor(battle),
        history: upTo,
        turn: parsed.data.turn,
      },
    });
    return Response.json({ id: scenarioId }, { status: 201 });
  }

  // A team-preview drill. Graded before the battle starts, so the answer is
  // committed rather than tested against the outcome.
  const snapshot = await loadSnapshotForDataset(battle.datasetId);
  if (!snapshot)
    return Response.json(
      { error: "The dataset this battle used is no longer available." },
      { status: 409 },
    );
  const matrix = buildMatchupMatrix(
    battle.formatId,
    battle.playerTeam,
    battle.opponentTeam,
  );
  const context: DrillContext = {
    formatId: battle.formatId,
    snapshot,
    myTeam: battle.playerTeam,
    theirTeam: battle.opponentTeam,
    matrix,
  };
  const bring = scoreBringFour(context, parsed.data.picked);
  const leads = parsed.data.leads
    ? scoreLeadPair(context, parsed.data.picked, parsed.data.leads)
    : undefined;

  await recordAttempt(auth.user.id, {
    kind: "bring-four",
    datasetId: battle.datasetId,
    battleId: battle.id,
    prompt: {
      myTeam: battle.playerTeam.map((member) => member.speciesId),
      theirTeam: battle.opponentTeam.map((member) => member.speciesId),
    },
    answer: { picked: parsed.data.picked, leads: parsed.data.leads },
    score: bring.score,
    feedback: bring.findings as unknown as Record<string, unknown>[],
  });
  if (leads)
    await recordAttempt(auth.user.id, {
      kind: "lead-pair",
      datasetId: battle.datasetId,
      battleId: battle.id,
      prompt: { picked: parsed.data.picked },
      answer: { leads: parsed.data.leads },
      score: leads.score,
      feedback: leads.findings as unknown as Record<string, unknown>[],
    });

  return Response.json({ bring, leads });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const { id } = await params;
  const deleted = await deleteBattle(auth.user.id, id);
  if (!deleted) return Response.json({ error: "Not found." }, { status: 404 });
  return new Response(null, { status: 204 });
}
