"use client";

import { Zap } from "lucide-react";
import type { ActivePokemonView, BattleView } from "@/lib/arena/types";

/**
 * The doubles field.
 *
 * Presentational only: every number here — HP, stats, the damage ranges on the
 * move buttons — is computed by the simulator on the server, because
 * `pokemon-showdown` cannot run in the browser.
 */

function statusLabel(status?: string) {
  if (!status) return undefined;
  const map: Record<string, string> = {
    par: "PAR",
    brn: "BRN",
    psn: "PSN",
    tox: "TOX",
    slp: "SLP",
    frz: "FRZ",
  };
  return map[status] ?? status.toUpperCase();
}

function hpTone(percent: number) {
  if (percent > 50) return "high";
  if (percent > 20) return "mid";
  return "low";
}

function Mon({
  mon,
  side,
  selected,
  targetable,
  onSelect,
}: {
  mon?: ActivePokemonView;
  side: "player" | "opponent";
  selected?: boolean;
  targetable?: boolean;
  onSelect?: () => void;
}) {
  if (!mon)
    return <div className={`field-mon empty ${side}`} aria-hidden="true" />;
  const boosts = Object.entries(mon.boosts).filter(([, stage]) => stage !== 0);
  const content = (
    <>
      <div className="field-sprite-wrap">
        {mon.spriteUrl && (
          // Plain img: the sprite host is remote and next/image optimization is
          // metered on the deploy target.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className={`field-sprite${mon.fainted ? " fainted" : ""}`}
            src={mon.spriteUrl}
            alt={mon.displayName}
            width={96}
            height={96}
          />
        )}
      </div>
      <div className="field-info">
        <span className="field-name">
          {mon.displayName}
          {statusLabel(mon.status) && (
            <i className="field-status">{statusLabel(mon.status)}</i>
          )}
        </span>
        <span className={`hp-bar ${hpTone(mon.hpPercent)}`}>
          <i style={{ width: `${mon.hpPercent}%` }} />
        </span>
        <span className="field-meta">
          {mon.hpPercent}%
          {mon.stats?.spe !== undefined && ` · ${mon.stats.spe} Spe`}
          {mon.item && ` · ${mon.item}`}
        </span>
        {boosts.length > 0 && (
          <span className="boost-row">
            {boosts.map(([stat, stage]) => (
              <i
                key={stat}
                className={stage > 0 ? "boost-up" : "boost-down"}
              >{`${stage > 0 ? "+" : ""}${stage} ${stat}`}</i>
            ))}
          </span>
        )}
      </div>
    </>
  );
  if (!targetable)
    return (
      <div className={`field-mon ${side}${mon.fainted ? " is-fainted" : ""}`}>
        {content}
      </div>
    );
  return (
    <button
      type="button"
      className={`field-mon ${side} targetable${selected ? " selected" : ""}`}
      onClick={onSelect}
      aria-pressed={selected}
    >
      {content}
    </button>
  );
}

export default function BattleField({
  view,
  targeting,
  selectedTarget,
  onPickTarget,
}: {
  view: BattleView;
  /** True while the player is choosing which foe a move hits. */
  targeting?: boolean;
  selectedTarget?: string;
  onPickTarget?: (position: string) => void;
}) {
  return (
    <div className="battle-field">
      <div className="field-row opponent-row">
        {[0, 1].map((index) => (
          <Mon
            key={index}
            mon={view.opponent.active[index]}
            side="opponent"
            targetable={
              targeting &&
              !!view.opponent.active[index] &&
              !view.opponent.active[index]?.fainted
            }
            selected={selectedTarget === view.opponent.active[index]?.position}
            onSelect={() => {
              const position = view.opponent.active[index]?.position;
              if (position) onPickTarget?.(position);
            }}
          />
        ))}
      </div>

      <div className="field-middle">
        <div className="speed-strip" aria-label="Speed order this turn">
          <span className="tiny-label">
            <Zap size={10} />
            {view.trickRoom ? "Trick Room order" : "Speed order"}
          </span>
          {view.speedOrder.map((entry, index) => {
            const mine = entry.position.startsWith("p1");
            return (
              <span
                key={entry.position}
                className={`speed-chip${mine ? " mine" : ""}`}
              >
                {index + 1}. {entry.displayName}
                {/* Named explicitly: in a mirror match colour alone cannot say
                    whose Pokémon a chip refers to. */}
                <b>{mine ? "you" : "them"}</b>
                <i>{entry.speed}</i>
              </span>
            );
          })}
        </div>
        {(view.field.weather ||
          view.field.terrain ||
          view.field.pseudoWeather.length > 0 ||
          view.player.conditions.length > 0 ||
          view.opponent.conditions.length > 0) && (
          <div className="field-conditions">
            {view.field.weather && (
              <span className="field-tag">{view.field.weather}</span>
            )}
            {view.field.terrain && (
              <span className="field-tag">{view.field.terrain}</span>
            )}
            {view.field.pseudoWeather.map((effect) => (
              <span className="field-tag" key={effect}>
                {effect}
              </span>
            ))}
            {view.player.conditions.map((condition) => (
              <span className="field-tag mine" key={`p-${condition.id}`}>
                {condition.name} (you)
              </span>
            ))}
            {view.opponent.conditions.map((condition) => (
              <span className="field-tag" key={`o-${condition.id}`}>
                {condition.name} (them)
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="field-row player-row">
        {[0, 1].map((index) => (
          <Mon key={index} mon={view.player.active[index]} side="player" />
        ))}
      </div>
    </div>
  );
}
