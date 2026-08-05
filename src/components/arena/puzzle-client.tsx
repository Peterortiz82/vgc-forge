"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Lightbulb } from "lucide-react";
import BattleField from "@/components/arena/battle-field";
import { needsTarget, type BattleView, type MoveView } from "@/lib/arena/types";
import type { ScenarioGrade } from "@/lib/arena/scenarios";

/**
 * A scenario puzzle: one position, one question.
 *
 * The position is rebuilt server-side from a pointer into a replay, so a puzzle is
 * always exactly the game state it claims to be. Answers are graded by regret
 * against the strongest line rather than right-or-wrong, because "you gave up
 * a third of a Pokémon" teaches more than "wrong".
 */

type Payload = {
  scenario: { id: string; label: string; difficulty: string; turn: number };
  view: BattleView;
};

export default function PuzzleClient({ puzzleId }: { puzzleId: string }) {
  const [payload, setPayload] = useState<Payload>();
  const [pending, setPending] = useState<(string | undefined)[]>([]);
  const [labels, setLabels] = useState<(string | undefined)[]>([]);
  const [targeting, setTargeting] = useState<{
    slot: number;
    move: MoveView;
    index: number;
  }>();
  const [grade, setGrade] = useState<ScenarioGrade>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/vgc/scenarios/${puzzleId}`);
      const data = (await response.json()) as Payload & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not load puzzle.");
      setPayload(data);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not load puzzle.",
      );
    }
  }, [puzzleId]);

  useEffect(() => {
    void load();
  }, [load]);

  const view = payload?.view;
  const slots = view?.request.kind === "move" ? view.request.slots : [];
  const ready =
    slots.length > 0 &&
    slots.every((slot, index) => {
      const mon = view?.player.active.find(
        (entry) => entry?.position === slot.position,
      );
      return !mon || mon.fainted || pending[index];
    });

  const pickMove = (slot: number, move: MoveView, index: number) => {
    if (needsTarget(move)) {
      setTargeting({ slot, move, index });
      return;
    }
    setPending((current) => {
      const next = [...current];
      next[slot] = `move ${index + 1}`;
      return next;
    });
    setLabels((current) => {
      const next = [...current];
      next[slot] = move.name;
      return next;
    });
  };

  const pickTarget = (position: string) => {
    if (!targeting) return;
    const number = position.endsWith("b") ? 2 : 1;
    setPending((current) => {
      const next = [...current];
      next[targeting.slot] = `move ${targeting.index + 1} ${number}`;
      return next;
    });
    setLabels((current) => {
      const next = [...current];
      next[targeting.slot] = `${targeting.move.name} → ${position}`;
      return next;
    });
    setTargeting(undefined);
  };

  const submit = async () => {
    if (!view) return;
    setBusy(true);
    setError(undefined);
    try {
      const command = slots
        .map((slot, index) => {
          const mon = view.player.active.find(
            (entry) => entry?.position === slot.position,
          );
          if (!mon || mon.fainted) return "pass";
          return pending[index] ?? "pass";
        })
        .join(", ");
      const response = await fetch(`/api/vgc/scenarios/${puzzleId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ command }),
      });
      const data = (await response.json()) as {
        grade?: ScenarioGrade;
        error?: string;
      };
      if (!response.ok || !data.grade)
        throw new Error(data.error ?? "Could not grade that answer.");
      setGrade(data.grade);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Grading failed.");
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
    return <p className="usage-help">Loading the puzzle…</p>;

  return (
    <div className="arena-stage">
      <div className="arena-header">
        <div>
          <p className="eyebrow">
            <Link className="crumb" href="/arena">
              <ArrowLeft size={11} /> ARENA
            </Link>
          </p>
          <h1>What do you play here?</h1>
          <p className="arena-sub">
            <span className={`difficulty ${payload.scenario.difficulty}`}>
              {payload.scenario.difficulty}
            </span>{" "}
            {payload.scenario.label}
          </p>
        </div>
      </div>

      <BattleField
        view={view}
        targeting={!!targeting}
        onPickTarget={pickTarget}
      />

      <div className="arena-controls">
        <div className="move-panel">
          {targeting && (
            <p className="arena-notice">
              Choose a target for {targeting.move.name} above.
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
                  {labels[slotIndex] && (
                    <span className="pending-chip">{labels[slotIndex]}</span>
                  )}
                </div>
                <div className="move-grid">
                  {(mon.moves ?? []).map((move, index) => {
                    const best = move.damage?.reduce(
                      (top, entry) =>
                        !top || entry.maxPercent > top.maxPercent ? entry : top,
                      undefined as (typeof move.damage)[number] | undefined,
                    );
                    return (
                      <button
                        key={`${move.id}-${index}`}
                        type="button"
                        className={`move-button type-${move.type.toLowerCase()}`}
                        disabled={busy || !!grade || move.disabled}
                        onClick={() => pickMove(slotIndex, move, index)}
                      >
                        <span className="move-button-name">{move.name}</span>
                        <span className="move-button-meta">
                          {move.category === "Status"
                            ? move.category
                            : `${move.basePower} BP`}
                        </span>
                        {best && (
                          <span
                            className={`move-damage${best.kos ? " kos" : ""}`}
                          >
                            {best.minPercent}–{best.maxPercent}%
                            {best.kos ? " KO" : ""}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {error && (
            <p className="arena-notice" role="alert">
              {error}
            </p>
          )}
          {!grade && (
            <div className="move-actions">
              <button
                className="primary-button"
                disabled={!ready || busy || !!targeting}
                onClick={submit}
              >
                {busy ? "Grading…" : "Commit to this line"}
              </button>
            </div>
          )}
        </div>

        {grade ? (
          <div className="arena-panel">
            <div className="drill-score">
              <span className="drill-score-value">{grade.score}</span>
              <span className="drill-score-headline">{grade.headline}</span>
            </div>
            <p className="arena-help">
              Ranked {grade.rank} of the lines considered
              {grade.regret > 0 && `, giving up ${grade.regret.toFixed(1)}`}.
            </p>
            <p className="tiny-label">
              <Lightbulb size={11} /> Strongest lines
            </p>
            <ol className="review-list">
              {grade.ranked.slice(0, 5).map((line, index) => (
                <li key={line.command}>
                  <span className="review-rank">{index + 1}</span>
                  <span className="review-summary">{line.summary}</span>
                  <code>{line.command}</code>
                  <i>
                    {line.regret === 0 ? "best" : `−${line.regret.toFixed(1)}`}
                  </i>
                </li>
              ))}
            </ol>
            <p className="arena-caveat">{grade.caveat}</p>
            <div className="move-actions">
              <Link className="button-ghost" href="/arena">
                Back to the arena
              </Link>
            </div>
          </div>
        ) : (
          <div className="arena-panel log-panel">
            <p className="tiny-label">How you got here</p>
            <div className="battle-log">
              {view.log.slice(-24).map((entry, index) => (
                <p key={index} className={`log-line log-${entry.kind}`}>
                  {entry.text}
                </p>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
