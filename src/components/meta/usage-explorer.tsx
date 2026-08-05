"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Search, ShieldAlert, Users } from "lucide-react";
import type {
  SpeciesUsageDetail,
  UsageLeader,
  UsageOption,
} from "@/lib/competitive/usage-queries";
import { abilityName, itemName, moveName } from "@/lib/pokemon/names";
import { STAT_KEYS, computeStats, statLabel } from "@/lib/pokemon/stats";
import { formatCount } from "@/lib/format";

/**
 * Browsable per-Pokémon usage. The leaderboard is server-rendered; picking a
 * Pokémon fetches its full breakdown, because loading every option row for 355
 * species up front would be megabytes for data nobody has asked to see yet.
 */

type Group = {
  label: string;
  options: UsageOption[];
  format: (value: string) => string;
};

/**
 * Chaos publishes an option row even when the concept does not apply — Champions
 * has Mega Evolution rather than Terastallization, so every Pokémon reports
 * `tera: nothing 100%`. Showing that as data would be noise.
 */
const meaningful = (options: UsageOption[]) =>
  options.filter((option) => option.name.toLowerCase() !== "nothing");

function Bar({
  option,
  format,
}: {
  option: UsageOption;
  format: (value: string) => string;
}) {
  const percent = Math.max(0, Math.min(100, option.usage * 100));
  return (
    <li className="usage-bar-row">
      <span className="usage-bar-label" title={format(option.name)}>
        {format(option.name)}
      </span>
      <span className="usage-bar">
        <i style={{ width: `${percent}%` }} />
      </span>
      <span className="usage-bar-value">{percent.toFixed(1)}%</span>
    </li>
  );
}

function OptionGroup({ group }: { group: Group }) {
  const options = meaningful(group.options);
  const [expanded, setExpanded] = useState(false);
  if (!options.length) return null;
  const shown = expanded ? options.slice(0, 40) : options.slice(0, 6);
  return (
    <section className="usage-group">
      <p className="tiny-label">
        {group.label}
        <i className="usage-count">{options.length}</i>
      </p>
      <ul className="usage-bar-list">
        {shown.map((option) => (
          <Bar key={option.name} option={option} format={group.format} />
        ))}
      </ul>
      {options.length > 6 && (
        <button
          type="button"
          className="usage-more"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Show less" : `Show all ${options.length}`}
        </button>
      )}
    </section>
  );
}

function Detail({ detail }: { detail: SpeciesUsageDetail }) {
  const { species } = detail;
  const topSpread = detail.spreads[0];
  const stats = topSpread
    ? computeStats(species.baseStats, {
        nature: topSpread.nature,
        evs: topSpread.evs,
      })
    : undefined;
  return (
    <div className="usage-detail">
      <div className="usage-detail-head">
        <div>
          <p className="eyebrow">
            #{species.dexNumber} · {species.types.filter(Boolean).join(" / ")}
          </p>
          <h2>{species.displayName}</h2>
          <p className="usage-detail-sub">
            {(species.usage * 100).toFixed(2)}% usage ·{" "}
            {formatCount(species.rawCount)} teams
            {species.threatRank ? ` · meta threat #${species.threatRank}` : ""}
          </p>
        </div>
      </div>

      <div className="usage-stat-row">
        {STAT_KEYS.map((key) => (
          <span key={key}>
            {statLabel(key)}
            <strong>{species.baseStats[key]}</strong>
          </span>
        ))}
      </div>
      {stats && topSpread && (
        <p className="usage-note">
          At the most-used spread ({topSpread.nature},{" "}
          {(topSpread.usage * 100).toFixed(1)}% of teams) this ends up with{" "}
          {STAT_KEYS.map((key) => `${stats[key]} ${statLabel(key)}`).join(
            " · ",
          )}
          . Champions has {formatCount(detail.spreads.length)} distinct spreads
          recorded here, so treat any single one as a common build rather than
          the build.
        </p>
      )}

      <div className="usage-groups">
        <OptionGroup
          group={{ label: "Items", options: detail.items, format: itemName }}
        />
        <OptionGroup
          group={{ label: "Moves", options: detail.moves, format: moveName }}
        />
        <OptionGroup
          group={{
            label: "Abilities",
            options: detail.abilities,
            format: abilityName,
          }}
        />
        <OptionGroup
          group={{
            label: "Tera types",
            options: detail.teraTypes,
            format: (value) => value,
          }}
        />
        <OptionGroup
          group={{
            label: "Spreads",
            options: detail.spreads.map((spread) => ({
              name: spread.name,
              usage: spread.usage,
            })),
            format: (value) => value.replace(":", " "),
          }}
        />
      </div>

      {detail.teammates.length > 0 && (
        <section className="usage-group">
          <p className="tiny-label">
            <Users size={11} /> Most-lifted teammates
          </p>
          <p className="usage-help">
            Lift is how much more often they appear together than chance would
            predict. High conditional usage with low lift just means a popular
            Pokémon.
          </p>
          <ul className="usage-teammates">
            {detail.teammates.slice(0, 8).map((mate) => (
              <li key={mate.speciesId}>
                <span>{mate.displayName}</span>
                <i>{(mate.conditionalUsage * 100).toFixed(0)}% together</i>
                <b>lift {mate.lift.toFixed(2)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}

      {meaningful(detail.checksAndCounters).length > 0 && (
        <section className="usage-group">
          <p className="tiny-label">
            <ShieldAlert size={11} /> Checks and counters
          </p>
          <p className="usage-help">
            Smogon&apos;s encounter-based measure of what beat this Pokémon on
            the ladder. It is evidence of outcomes, not a claim about optimal
            play.
          </p>
          <ul className="usage-bar-list">
            {meaningful(detail.checksAndCounters)
              .slice(0, 8)
              .map((option) => (
                <Bar
                  key={option.name}
                  option={option}
                  format={(value) => value}
                />
              ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function UsageExplorer({
  formatId,
  leaders,
  datasetLabel,
}: {
  formatId: string;
  leaders: UsageLeader[];
  datasetLabel: string;
}) {
  const [selected, setSelected] = useState<string | undefined>(
    leaders[0]?.speciesId,
  );
  const [detail, setDetail] = useState<SpeciesUsageDetail>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return leaders;
    return leaders.filter((leader) =>
      leader.displayName.toLowerCase().includes(needle),
    );
  }, [leaders, query]);

  const load = useCallback(
    (speciesId: string) => {
      setLoading(true);
      setError(undefined);
      void fetch(
        `/api/vgc/usage?format=${encodeURIComponent(formatId)}&pokemon=${encodeURIComponent(speciesId)}`,
      )
        .then(async (response) => {
          if (!response.ok) throw new Error("Usage detail unavailable.");
          return (await response.json()) as { detail: SpeciesUsageDetail };
        })
        .then((payload) => setDetail(payload.detail))
        .catch((cause: Error) => setError(cause.message))
        .finally(() => setLoading(false));
    },
    [formatId],
  );

  useEffect(() => {
    if (selected) load(selected);
  }, [selected, load]);

  const maxUsage = leaders[0]?.usage ?? 1;

  return (
    <div className="usage-layout">
      <div className="card usage-list-card">
        <label className="speed-search usage-search">
          <Search size={13} />
          <input
            type="search"
            value={query}
            placeholder="Find a Pokémon"
            aria-label="Find a Pokémon"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <ul className="usage-leaders">
          {visible.map((leader) => (
            <li key={leader.speciesId}>
              <button
                type="button"
                className={`usage-leader${selected === leader.speciesId ? " active" : ""}`}
                onClick={() => setSelected(leader.speciesId)}
                aria-current={
                  selected === leader.speciesId ? "true" : undefined
                }
              >
                <span className="usage-leader-rank">{leader.rank}</span>
                <span className="usage-leader-name">{leader.displayName}</span>
                <span className="usage-leader-bar">
                  <i style={{ width: `${(leader.usage / maxUsage) * 100}%` }} />
                </span>
                <span className="usage-leader-value">
                  {(leader.usage * 100).toFixed(1)}%
                </span>
              </button>
            </li>
          ))}
          {visible.length === 0 && (
            <li className="empty-state">No Pokémon matches that search.</li>
          )}
        </ul>
      </div>
      <div className="card card-pad usage-detail-card">
        {error && <p className="notice">{error}</p>}
        {loading && !detail && <p className="usage-help">Loading usage…</p>}
        {detail && <Detail detail={detail} />}
        <p className="usage-source">
          {datasetLabel}. Smogon chaos publishes marginal usage per field, not
          correlated sets, so an item at 74% and a move at 25% are independent
          facts about the population rather than one build.
        </p>
      </div>
    </div>
  );
}
