"use client";

import { useMemo, useState } from "react";
import { Search, Users, Zap } from "lucide-react";
import {
  SpeedTierEntry,
  SpeedToggles,
  applyToggles,
  compareSpeed,
} from "@/lib/speed/tiers";
import { computeStats, spreadLabel } from "@/lib/pokemon/stats";
import { useTeamStore } from "@/store/team-store";

/**
 * The speed table. Rows arrive pre-computed from the server (they need the
 * dataset), but every toggle is applied in the browser because the stat math is
 * framework-agnostic — flicking Tailwind should not cost a round trip.
 */

type Filter = "all" | "meta" | "mine";

const USAGE_TIERS = [
  { label: "All", value: 0 },
  { label: "≥1%", value: 0.01 },
  { label: "≥5%", value: 0.05 },
] as const;

/** The viewer's own team members, computed from the builder's current slots. */
function useMyTeamRows(): SpeedTierEntry[] {
  const slots = useTeamStore((state) => state.slots);
  const catalog = useTeamStore((state) => state.catalog);
  return useMemo(() => {
    const rows: SpeedTierEntry[] = [];
    for (const slot of slots) {
      // Only live profiles carry real base stats; the offline seed invents them.
      const profile = catalog.find(
        (entry) => entry.speciesId === slot.speciesId,
      );
      if (!profile) continue;
      const stats = computeStats(profile.baseStats, {
        nature: slot.set.nature,
        evs: slot.set.evs,
      });
      rows.push({
        speciesId: slot.speciesId,
        displayName: profile.displayName,
        types: profile.types,
        spriteUrl: profile.spriteUrl,
        usage: 0,
        baseSpeed: profile.baseStats.spe,
        speed: stats.spe,
        modifiedSpeed: stats.spe,
        nature: slot.set.nature,
        evs: slot.set.evs,
        spreadLabel: spreadLabel(slot.set.nature, slot.set.evs),
        spreadShare: 0,
        item: slot.set.item,
        itemShare: 0,
        mine: true,
      });
    }
    return rows;
  }, [slots, catalog]);
}

export default function SpeedTierExplorer({
  rows,
  datasetLabel,
}: {
  rows: SpeedTierEntry[];
  datasetLabel: string;
}) {
  const [toggles, setToggles] = useState<SpeedToggles>({});
  const [filter, setFilter] = useState<Filter>("meta");
  const [usageFloor, setUsageFloor] = useState<number>(0.01);
  const [query, setQuery] = useState("");
  const mine = useMyTeamRows();
  const mineIds = useMemo(
    () => new Set(mine.map((row) => row.speciesId)),
    [mine],
  );

  const set = <K extends keyof SpeedToggles>(key: K, value: SpeedToggles[K]) =>
    setToggles((current) => ({ ...current, [key]: value }));

  // Mine are merged in even below the usage floor, so a niche pick on your own
  // team never disappears from its own speed table.
  const merged = useMemo(() => {
    const base = rows.filter((row) => !mineIds.has(row.speciesId));
    return applyToggles([...base, ...mine], toggles);
  }, [rows, mine, mineIds, toggles]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return merged.filter((row) => {
      if (filter === "mine" && !row.mine) return false;
      if (filter === "meta" && !row.mine && row.usage < usageFloor)
        return false;
      if (needle && !row.displayName.toLowerCase().includes(needle))
        return false;
      return true;
    });
  }, [merged, filter, usageFloor, query]);

  const field = useMemo(
    () => merged.filter((row) => !row.mine && row.usage >= usageFloor),
    [merged, usageFloor],
  );

  return (
    <>
      <div className="card card-pad speed-controls">
        <div className="speed-toggle-row">
          <p className="tiny-label">
            <Zap size={11} /> Field
          </p>
          <div className="chip-row">
            <Toggle
              label="Tailwind"
              active={!!toggles.tailwind}
              onClick={() => set("tailwind", !toggles.tailwind)}
            />
            <Toggle
              label="Trick Room"
              active={!!toggles.trickRoom}
              onClick={() => set("trickRoom", !toggles.trickRoom)}
            />
            <Toggle
              label="Choice Scarf"
              active={!!toggles.choiceScarf}
              onClick={() => set("choiceScarf", !toggles.choiceScarf)}
            />
            <Toggle
              label="Booster Speed"
              active={!!toggles.boosterSpeed}
              onClick={() => set("boosterSpeed", !toggles.boosterSpeed)}
            />
            <Toggle
              label="Paralysis"
              active={!!toggles.paralysis}
              onClick={() => set("paralysis", !toggles.paralysis)}
            />
            <Toggle
              label="Icy Wind −1"
              active={toggles.stage === -1}
              onClick={() => set("stage", toggles.stage === -1 ? 0 : -1)}
            />
            <Toggle
              label="Icy Wind −2"
              active={toggles.stage === -2}
              onClick={() => set("stage", toggles.stage === -2 ? 0 : -2)}
            />
          </div>
        </div>
        <div className="speed-toggle-row">
          <p className="tiny-label">Show</p>
          <div className="chip-row">
            <Toggle
              label="Meta"
              active={filter === "meta"}
              onClick={() => setFilter("meta")}
            />
            <Toggle
              label="Everything"
              active={filter === "all"}
              onClick={() => setFilter("all")}
            />
            <Toggle
              label="My team"
              active={filter === "mine"}
              onClick={() => setFilter("mine")}
            />
            {filter === "meta" &&
              USAGE_TIERS.map((tier) => (
                <Toggle
                  key={tier.label}
                  label={tier.label}
                  active={usageFloor === tier.value}
                  onClick={() => setUsageFloor(tier.value)}
                />
              ))}
          </div>
          <label className="speed-search">
            <Search size={13} />
            <input
              type="search"
              value={query}
              placeholder="Find a Pokémon"
              aria-label="Find a Pokémon"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </div>
        <p className="speed-note">
          Speeds are final in-game values for Pokémon Champions, which has no
          IVs and no level term. Each row uses that Pokémon&apos;s{" "}
          <strong>most-used</strong> spread from {datasetLabel} — the common
          build, not the only one. Toggles apply to the whole field at once so
          you read the race rather than one row.
        </p>
      </div>

      {mine.length > 0 && (
        <div className="card card-pad">
          <p className="tiny-label">
            <Users size={11} /> Your team in this field
          </p>
          <div className="my-speed-grid">
            {applyToggles(mine, toggles).map((row) => {
              const comparison = compareSpeed(
                row.modifiedSpeed,
                field,
                toggles,
              );
              return (
                <div className="my-speed" key={row.speciesId}>
                  <strong>{row.displayName}</strong>
                  <span className="my-speed-value">{row.modifiedSpeed}</span>
                  <span className="my-speed-detail">
                    {toggles.trickRoom ? "Moves before" : "Outspeeds"}{" "}
                    {Math.round(comparison.percentile * 100)}% of the field
                    {comparison.ties > 0 && ` · ${comparison.ties} speed tie`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="card speed-table-card">
        <div className="speed-table" role="table" aria-label="Speed tiers">
          <div className="speed-row speed-head" role="row">
            <span role="columnheader">#</span>
            <span role="columnheader">Pokémon</span>
            <span role="columnheader">Speed</span>
            <span role="columnheader">Base</span>
            <span role="columnheader">Spread</span>
            <span role="columnheader">Item</span>
            <span role="columnheader">Usage</span>
          </div>
          {visible.map((row, index) => (
            <div
              className={`speed-row${row.mine ? " mine" : ""}`}
              role="row"
              key={`${row.speciesId}-${row.mine ? "mine" : "meta"}`}
            >
              <span role="cell" className="speed-rank">
                {index + 1}
              </span>
              <span role="cell" className="speed-name">
                {row.spriteUrl && (
                  // Plain img: the sprite host is remote and next/image
                  // optimization is metered on the deploy target.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={row.spriteUrl} alt="" width={32} height={32} />
                )}
                <span>
                  {row.displayName}
                  {row.mine && <i className="mine-flag">yours</i>}
                </span>
              </span>
              <span role="cell" className="speed-value">
                {row.modifiedSpeed}
                {row.modifiedSpeed !== row.speed && (
                  <i className="speed-base-hint">from {row.speed}</i>
                )}
              </span>
              <span role="cell" className="speed-dim">
                {row.baseSpeed}
              </span>
              <span role="cell" className="speed-dim">
                {row.spreadLabel}
                {row.spreadShare > 0 && (
                  <i className="speed-share">
                    {Math.round(row.spreadShare * 100)}%
                  </i>
                )}
              </span>
              <span role="cell" className="speed-dim">
                {row.item ?? "—"}
                {row.itemShare > 0 && (
                  <i className="speed-share">
                    {Math.round(row.itemShare * 100)}%
                  </i>
                )}
              </span>
              <span role="cell" className="speed-dim">
                {row.usage > 0 ? `${(row.usage * 100).toFixed(1)}%` : "—"}
              </span>
            </div>
          ))}
          {visible.length === 0 && (
            <p className="empty-state">
              Nothing matches that filter. Try widening the usage floor.
            </p>
          )}
        </div>
      </div>
    </>
  );
}

function Toggle({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`filter-chip${active ? " active" : ""}`}
      aria-pressed={active}
      onClick={onClick}
    >
      {label}
    </button>
  );
}
