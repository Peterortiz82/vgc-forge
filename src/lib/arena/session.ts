import { dispose, replay, sideChoice, viewFor } from "./engine";
import { chooseAction } from "./policy";
import type { BattleSpec, BattleView } from "./types";
import type { BattleStatus, StoredBattle } from "@/lib/user/battles";

/**
 * The turn loop that sits between a stored battle and a rendered one.
 *
 * Kept out of the route handlers because it is the only place that understands
 * how a human choice and the AI's replies interleave: after the player commits,
 * the AI may need to answer a move request, then both sides may need to answer a
 * forced switch, and any of those can end the battle. Doing that in a route would
 * put game rules in the transport layer.
 */

export const specFor = (battle: StoredBattle): BattleSpec => ({
  formatId: battle.formatId,
  seed: battle.seed,
  player: battle.playerTeam,
  opponent: battle.opponentTeam,
});

export type AdvanceResult = {
  view: BattleView;
  choices: string[];
  status: BattleStatus;
  turn: number;
  result: string | null;
  /** Set when a stored choice no longer replays, which means the engine changed. */
  desynced?: string;
};

const statusFor = (view: BattleView): BattleStatus => {
  if (!view.ended) return "active";
  if (view.winner === "player") return "won";
  if (view.winner === "opponent") return "lost";
  return "tied";
};

/**
 * Replays the battle, lets the AI answer everything it owes, and returns the
 * player's view.
 *
 * `playerCommand` is optional so the same function serves "just show me the
 * battle" and "here is my move". The AI is driven to a fixed point rather than
 * one step, because a single player choice can cascade: their move resolves, a
 * Pokémon faints, and the AI must then pick a replacement before the player has
 * anything to answer.
 */
export function advance(
  battle: StoredBattle,
  playerCommand?: string,
): AdvanceResult {
  const spec = specFor(battle);
  const choices = [...battle.choices];
  if (playerCommand) choices.push(sideChoice("p1", playerCommand));

  // The AI answers until nothing is owed. Bounded because each iteration must
  // either add a choice or stop, and a battle cannot need more than a few
  // hundred decisions.
  for (let guard = 0; guard < 64; guard += 1) {
    const attempt = replay(spec, choices);
    try {
      if (attempt.rejected) {
        // Fall back to the history that does still replay, so the player sees the
        // battle up to the divergence rather than an error page.
        const safe = replay(spec, attempt.accepted);
        try {
          const view = viewFor(safe.battle, "p1", { withMoves: true });
          return {
            view,
            choices: attempt.accepted,
            status: statusFor(view),
            turn: view.turn,
            result: null,
            desynced: attempt.rejected.reason,
          };
        } finally {
          dispose(safe.battle);
        }
      }
      if (attempt.battle.ended) break;
      const aiView = viewFor(attempt.battle, "p2", {
        withMoves: true,
        withFoeMoves: true,
      });
      if (aiView.request.kind === "wait" || aiView.request.kind === "done")
        break;
      const command = chooseAction({
        view: aiView,
        level: battle.aiLevel,
        seed: battle.seed,
        choiceIndex: choices.length,
        // The AI models the human from the human's own stored choices.
        opponentHistory: choices.filter((choice) => choice.startsWith("p1|")),
      });
      if (!command) break;
      choices.push(sideChoice("p2", command));
    } finally {
      dispose(attempt.battle);
    }
  }

  const final = replay(spec, choices);
  try {
    const view = viewFor(final.battle, "p1", { withMoves: true });
    const status = statusFor(view);
    return {
      view,
      choices,
      status,
      turn: view.turn,
      result: view.ended
        ? view.winner === "player"
          ? "You won."
          : view.winner === "opponent"
            ? `${battle.opponentLabel} won.`
            : "Tied."
        : null,
    };
  } finally {
    dispose(final.battle);
  }
}

/**
 * The stored choices that produce the start of a given turn.
 *
 * Found by replaying rather than counting, because a turn consumes a variable
 * number of decisions once forced switches are involved.
 */
export function historyUpToTurn(
  battle: Pick<
    StoredBattle,
    "choices" | "formatId" | "seed" | "playerTeam" | "opponentTeam"
  >,
  turn: number,
): string[] {
  const spec = specFor(battle as StoredBattle);
  for (let count = 0; count <= battle.choices.length; count += 1) {
    const attempt = replay(spec, battle.choices.slice(0, count));
    try {
      if (attempt.rejected) break;
      if (attempt.battle.turn >= turn && !attempt.battle.ended)
        return battle.choices.slice(0, count);
    } finally {
      dispose(attempt.battle);
    }
  }
  return [...battle.choices];
}

/**
 * The view as it stood at the start of a given turn, for post-game review.
 *
 * Free because the battle is a replay: truncate the choice list at the last
 * decision made before that turn and rebuild. No stored frames, no snapshots.
 */
export function viewAtTurn(
  battle: StoredBattle,
  turn: number,
): BattleView | undefined {
  const spec = specFor(battle);
  const attempt = replay(spec, historyUpToTurn(battle, turn));
  try {
    if (attempt.rejected || attempt.battle.ended) return undefined;
    if (attempt.battle.turn < turn) return undefined;
    return viewFor(attempt.battle, "p1", {
      withMoves: true,
      withFoeMoves: true,
    });
  } finally {
    dispose(attempt.battle);
  }
}
