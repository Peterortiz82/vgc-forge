"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bookmark,
  Flag,
  RotateCcw,
  ScrollText,
  Swords,
} from "lucide-react";
import BattleField from "@/components/arena/battle-field";
import PreviewDrill from "@/components/arena/preview-drill";
import {
  needsTarget,
  type BattleMember,
  type BattleView,
  type MoveView,
} from "@/lib/arena/types";
import type { RankedAction } from "@/lib/arena/policy";

/**
 * The battle screen.
 *
 * The server owns the whole game: it replays from stored choices, runs the AI, and
 * returns a view. This component's only job is to turn clicks into a Showdown
 * choice string and render what comes back — which is why a reload resumes exactly
 * where you left off.
 */

type BattleMeta = {
  id: string;
  opponentLabel: string;
  opponentSource: string;
  aiLevel: string;
  status: string;
  formatId: string;
  playerTeam: BattleMember[];
  opponentTeam: BattleMember[];
};

type Payload = {
  battle: BattleMeta;
  view: BattleView;
  desynced?: string;
};

/** A per-slot pending choice while the player assembles the turn. */
type Pending = { command: string; label: string };

export default function BattleClient({ battleId }: { battleId: string }) {
  const [payload, setPayload] = useState<Payload>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<(Pending | undefined)[]>([]);
  const [targeting, setTargeting] = useState<{
    slot: number;
    move: MoveView;
    index: number;
  }>();
  const [review, setReview] = useState<{
    turn: number;
    alternatives: RankedAction[];
  }>();
  const [saved, setSaved] = useState<string>();
  const logRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      const response = await fetch(`/api/vgc/arena/${battleId}`);
      if (!response.ok) throw new Error("Could not load that battle.");
      const data = (await response.json()) as Payload;
      setPayload(data);
      setPending([]);
      setTargeting(undefined);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not load that battle.",
      );
    }
  }, [battleId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Keep the log scrolled to the newest line, the way a battle log should behave.
  useEffect(() => {
    const node = logRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [payload?.view.log.length]);

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch(`/api/vgc/arena/${battleId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as {
        view?: BattleView;
        error?: string;
        status?: string;
      };
      if (!response.ok) {
        setError(data.error ?? "That action was rejected.");
        if (data.view)
          setPayload((current) =>
            current ? { ...current, view: data.view! } : current,
          );
        return false;
      }
      if (data.view)
        setPayload((current) =>
          current
            ? {
                ...current,
                view: data.view!,
                battle: {
                  ...current.battle,
                  status: data.status ?? current.battle.status,
                },
              }
            : current,
        );
      setPending([]);
      setTargeting(undefined);
      return true;
    } catch {
      setError("That action could not be sent.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const view = payload?.view;
  const slots = useMemo(
    () => (view?.request.kind === "move" ? view.request.slots : []),
    [view],
  );

  const ready = useMemo(
    () =>
      slots.length > 0 &&
      slots.every((slot, index) => {
        const mon = view?.player.active.find(
          (entry) => entry?.position === slot.position,
        );
        // A fainted or absent slot needs no input.
        return !mon || mon.fainted || pending[index];
      }),
    [slots, pending, view],
  );

  const submitTurn = async () => {
    if (!view || view.request.kind !== "move") return;
    const command = slots
      .map((slot, index) => {
        const mon = view.player.active.find(
          (entry) => entry?.position === slot.position,
        );
        if (!mon || mon.fainted) return "pass";
        return pending[index]?.command ?? "pass";
      })
      .join(", ");
    await act({ action: "choice", command });
  };

  const pickMove = (slot: number, move: MoveView, index: number) => {
    if (needsTarget(move)) {
      setTargeting({ slot, move, index });
      return;
    }
    setPending((current) => {
      const next = [...current];
      next[slot] = { command: `move ${index + 1}`, label: move.name };
      return next;
    });
  };

  const pickTarget = (position: string) => {
    if (!targeting) return;
    const number = position.endsWith("b") ? 2 : 1;
    setPending((current) => {
      const next = [...current];
      next[targeting.slot] = {
        command: `move ${targeting.index + 1} ${number}`,
        label: `${targeting.move.name} → ${position}`,
      };
      return next;
    });
    setTargeting(undefined);
  };

  const pickSwitch = (slot: number, switchIndex: number, name: string) => {
    setPending((current) => {
      const next = [...current];
      next[slot] = {
        command: `switch ${switchIndex}`,
        label: `Switch to ${name}`,
      };
      return next;
    });
  };

  const openReview = async (turn: number) => {
    setBusy(true);
    try {
      const response = await fetch(`/api/vgc/arena/${battleId}?turn=${turn}`);
      if (!response.ok) throw new Error("That turn cannot be rebuilt.");
      const data = (await response.json()) as {
        turn: number;
        alternatives: RankedAction[];
      };
      setReview({ turn: data.turn, alternatives: data.alternatives });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Review failed.");
    } finally {
      setBusy(false);
    }
  };

  const savePuzzle = async (turn: number) => {
    setBusy(true);
    try {
      const response = await fetch(`/api/vgc/arena/${battleId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "save-scenario", turn }),
      });
      const data = (await response.json()) as { id?: string; error?: string };
      if (!response.ok || !data.id)
        throw new Error(data.error ?? "Could not save that turn.");
      setSaved(data.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };

  if (error && !payload)
    return (
      <div className="card card-pad">
        <p className="notice" role="alert">
          {error}
        </p>
        <Link className="button-ghost" href="/arena">
          <ArrowLeft size={14} /> Back to the arena
        </Link>
      </div>
    );
  if (!payload || !view)
    return <p className="usage-help">Loading the battle…</p>;

  return (
    <div className="arena-stage">
      <div className="arena-header">
        <div>
          <p className="eyebrow">
            <Link className="crumb" href="/arena">
              <ArrowLeft size={11} /> ARENA
            </Link>
          </p>
          <h1>{payload.battle.opponentLabel}</h1>
          <p className="arena-sub">
            {payload.battle.aiLevel} opponent · turn {view.turn}
            {view.ended &&
              ` · ${view.winner === "player" ? "you won" : view.winner === "opponent" ? "you lost" : "tied"}`}
          </p>
        </div>
        <div className="inline-actions">
          {!view.ended && (
            <button
              className="button-ghost danger"
              disabled={busy}
              onClick={() => act({ action: "forfeit" }).then(() => load())}
            >
              <Flag size={14} /> Forfeit
            </button>
          )}
          <Link className="button-ghost" href="/arena">
            <Swords size={14} /> New battle
          </Link>
        </div>
      </div>

      {payload.desynced && (
        <p className="arena-notice" role="alert">
          This battle could not be replayed past a certain point (
          {payload.desynced}). The board shows everything up to there.
        </p>
      )}
      {error && (
        <p className="arena-notice" role="alert">
          {error}
        </p>
      )}

      {view.request.kind === "teampreview" ? (
        <PreviewDrill
          battleId={battleId}
          maxChosen={view.request.maxChosen}
          myTeam={payload.battle.playerTeam}
          theirTeam={payload.battle.opponentTeam}
          onCommitted={load}
        />
      ) : (
        <>
          <BattleField
            view={view}
            targeting={!!targeting}
            selectedTarget={undefined}
            onPickTarget={pickTarget}
          />

          <div className="arena-controls">
            {view.ended ? (
              <div className="arena-panel">
                <h2>
                  {view.winner === "player"
                    ? "You won."
                    : view.winner === "opponent"
                      ? "You lost."
                      : "Tied."}
                </h2>
                <p className="arena-help">
                  Walk back through any turn to see what the coach would have
                  played, and save the interesting ones as puzzles.
                </p>
                <div className="turn-scrub">
                  {Array.from(
                    { length: Math.max(1, view.turn) },
                    (_, i) => i + 1,
                  ).map((turn) => (
                    <button
                      key={turn}
                      type="button"
                      className={`filter-chip${review?.turn === turn ? " active" : ""}`}
                      disabled={busy}
                      onClick={() => openReview(turn)}
                    >
                      T{turn}
                    </button>
                  ))}
                </div>
                {review && (
                  <div className="review-block">
                    <div className="section-heading">
                      <h3>Turn {review.turn}: strongest lines</h3>
                      <button
                        className="button-ghost"
                        disabled={busy}
                        onClick={() => savePuzzle(review.turn)}
                      >
                        <Bookmark size={13} />
                        {saved ? "Saved" : "Save as puzzle"}
                      </button>
                    </div>
                    <ol className="review-list">
                      {review.alternatives.map((line, index) => (
                        <li key={line.command}>
                          <span className="review-rank">{index + 1}</span>
                          <span className="review-summary">{line.summary}</span>
                          <code>{line.command}</code>
                          <i>
                            {line.regret === 0
                              ? "best"
                              : `−${line.regret.toFixed(1)}`}
                          </i>
                        </li>
                      ))}
                    </ol>
                    {saved && (
                      <p className="arena-help">
                        Saved. Find it under puzzles on the{" "}
                        <Link href="/arena">arena page</Link>.
                      </p>
                    )}
                  </div>
                )}
              </div>
            ) : view.request.kind === "switch" ? (
              <div className="arena-panel">
                <h2>Choose a replacement</h2>
                <div className="switch-grid">
                  {view.player.bench
                    .filter((entry) => !entry.active && !entry.fainted)
                    .map((entry) => (
                      <button
                        key={entry.switchIndex}
                        type="button"
                        className="switch-option"
                        disabled={busy}
                        onClick={() =>
                          act({
                            action: "choice",
                            command: `switch ${entry.switchIndex}`,
                          })
                        }
                      >
                        {entry.spriteUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={entry.spriteUrl}
                            alt=""
                            width={40}
                            height={40}
                          />
                        )}
                        <span>{entry.displayName}</span>
                        <i>{entry.hpPercent}%</i>
                      </button>
                    ))}
                </div>
              </div>
            ) : view.request.kind === "wait" ? (
              <div className="arena-panel">
                <h2>Waiting for the opponent…</h2>
                <button className="button-ghost" onClick={load} disabled={busy}>
                  <RotateCcw size={14} /> Refresh
                </button>
              </div>
            ) : (
              <div className="move-panel">
                {targeting && (
                  <p className="arena-notice">
                    Choose a target for {targeting.move.name} — click one of
                    their Pokémon above.
                    <button
                      className="button-ghost"
                      onClick={() => setTargeting(undefined)}
                    >
                      Cancel
                    </button>
                  </p>
                )}
                {slots.map((slot, slotIndex) => {
                  const mon = view.player.active.find(
                    (entry) => entry?.position === slot.position,
                  );
                  if (!mon || mon.fainted) return null;
                  return (
                    <div className="move-slot" key={slot.position}>
                      <div className="move-slot-head">
                        <strong>{mon.displayName}</strong>
                        {mon.locked && <i className="locked-flag">locked in</i>}
                        {pending[slotIndex] && (
                          <span className="pending-chip">
                            {pending[slotIndex]!.label}
                          </span>
                        )}
                      </div>
                      <div className="move-grid">
                        {(mon.moves ?? []).map((move, index) => {
                          const best = move.damage?.reduce(
                            (top, entry) =>
                              !top || entry.maxPercent > top.maxPercent
                                ? entry
                                : top,
                            undefined as
                              (typeof move.damage)[number] | undefined,
                          );
                          return (
                            <button
                              key={`${move.id}-${index}`}
                              type="button"
                              className={`move-button type-${move.type.toLowerCase()}${move.disabled ? " disabled" : ""}`}
                              disabled={busy || move.disabled || move.pp <= 0}
                              onClick={() => pickMove(slotIndex, move, index)}
                            >
                              <span className="move-button-name">
                                {move.name}
                              </span>
                              <span className="move-button-meta">
                                {move.category === "Status"
                                  ? move.category
                                  : `${move.basePower} BP`}{" "}
                                · {move.pp}/{move.maxPp}
                              </span>
                              {best && (
                                <span
                                  className={`move-damage${best.kos ? " kos" : ""}`}
                                >
                                  {best.minPercent}–{best.maxPercent}%
                                  {best.kos ? " KO" : ` ${best.koText}`}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                      {slot.canSwitch && (
                        <div className="switch-row">
                          {view.player.bench
                            .filter((entry) => !entry.active && !entry.fainted)
                            .map((entry) => (
                              <button
                                key={entry.switchIndex}
                                type="button"
                                className="switch-chip"
                                disabled={busy}
                                onClick={() =>
                                  pickSwitch(
                                    slotIndex,
                                    entry.switchIndex,
                                    entry.displayName,
                                  )
                                }
                              >
                                ⇄ {entry.displayName} {entry.hpPercent}%
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div className="move-actions">
                  <button
                    className="primary-button"
                    disabled={!ready || busy || !!targeting}
                    onClick={submitTurn}
                  >
                    {busy ? "Resolving…" : "Lock in turn"}
                  </button>
                </div>
              </div>
            )}

            <div className="arena-panel log-panel">
              <p className="tiny-label">
                <ScrollText size={11} /> Battle log
              </p>
              <div className="battle-log" ref={logRef}>
                {view.log.map((entry, index) => (
                  <p
                    key={index}
                    className={`log-line log-${entry.kind}${entry.side ? ` log-${entry.side}` : ""}`}
                  >
                    {entry.text}
                  </p>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
