"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Clipboard,
  Lock,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Unlock,
} from "lucide-react";
import { activeFormat } from "@/data/formats";
import { profiles, profileById } from "@/data/seed";
import { exportTeam } from "@/lib/export/showdown";
import { validateTeam } from "@/lib/validation/validate-team";
import { useTeamStore } from "@/store/team-store";
import {
  fetchLivePokemon,
  fetchLivePokemonList,
  PokeApiListEntry,
} from "@/lib/pokemon/pokeapi";

const sprite = (id: string, spriteUrl?: string, dexNumber?: number) =>
  spriteUrl ??
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${dexNumber ?? profileById[id]?.dexNumber}.png`;

export default function Builder() {
  const store = useTeamStore();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [liveCatalog, setLiveCatalog] = useState<PokeApiListEntry[]>([]);
  const [loadingSpecies, setLoadingSpecies] = useState<string>();
  const [catalogStatus, setCatalogStatus] = useState(
    "Loading PokéAPI catalog…",
  );
  const pickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    fetchLivePokemonList()
      .then((entries) => {
        setLiveCatalog(entries);
        setCatalogStatus(`${entries.length} species from PokéAPI`);
      })
      .catch(() =>
        setCatalogStatus("PokéAPI unavailable · using offline fallback"),
      );
  }, []);
  useEffect(() => {
    const closePicker = (event: MouseEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", closePicker);
    return () => document.removeEventListener("mousedown", closePicker);
  }, []);
  const chosen = new Set(store.slots.map((slot) => slot.speciesId));
  const matches = useMemo(
    () =>
      liveCatalog.length
        ? liveCatalog
            .filter((entry) =>
              entry.name
                .replaceAll("-", " ")
                .toLowerCase()
                .includes(query.toLowerCase()),
            )
            .slice(0, 8)
        : profiles
            .filter((profile) =>
              profile.displayName.toLowerCase().includes(query.toLowerCase()),
            )
            .slice(0, 8)
            .map((profile) => ({
              name: profile.speciesId,
              url: "",
              dexNumber: profile.dexNumber,
            })),
    [liveCatalog, query],
  );
  const issues = validateTeam(store.slots, activeFormat);
  const ready =
    store.slots.length === 6 &&
    !issues.some((issue) => issue.severity === "error");
  const copy = async () => {
    if (!ready) return;
    await navigator.clipboard.writeText(exportTeam(store.slots));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };
  const addLivePokemon = async (entry: PokeApiListEntry) => {
    if (chosen.has(entry.name) || store.slots.length >= 5 || loadingSpecies)
      return;
    setLoadingSpecies(entry.name);
    try {
      const live = await fetchLivePokemon(entry.name);
      store.addPokemon(live.profile, live.set);
    } catch {
      const fallback = profileById[entry.name];
      if (fallback) {
        const template = store.catalogSets[fallback.setTemplateIds[0]];
        if (template) store.addPokemon(fallback, template);
      }
      setCatalogStatus("PokéAPI request failed · kept available offline data");
    } finally {
      setLoadingSpecies(undefined);
      setQuery("");
      setOpen(false);
    }
  };
  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/">
          <span className="brand-mark">✦</span>
          <span>
            VGC <i>Forge</i>
          </span>
        </Link>
        <div className="header-actions">
          <span className="header-meta">{catalogStatus}</span>
          <button className="button-ghost" onClick={() => store.reset()}>
            <RotateCcw size={14} />
            Reset team
          </button>
        </div>
      </header>
      <main className="builder-wrap">
        <div className="page-intro">
          <div>
            <p className="eyebrow">TEAM LAB · {activeFormat.game}</p>
            <h1>Build your game plan.</h1>
            <p>
              Start with one to five favorites. Forge completes the team with
              explainable, locally generated recommendations.
            </p>
          </div>
          <span className="status-pill">Offline-ready dataset</span>
        </div>
        <div className="announce">
          The Pokémon catalog and canonical details come from{" "}
          <strong>PokéAPI v2</strong>. Competitive usage, partners, and VGC set
          evidence remain labeled fallback data because PokéAPI does not publish
          them.
        </div>
        <div className="workspace-grid">
          <section className="main-column">
            <section className="card card-pad">
              <div className="section-heading">
                <div>
                  <h2>Your six-slot core</h2>
                  <p>
                    Favorites lock automatically. Generated slots can be locked
                    or removed.
                  </p>
                </div>
                <div className="inline-actions">
                  <span className="tiny-label">
                    {store.slots.length} / 6 filled
                  </span>
                  <button
                    className="button-ghost"
                    disabled={!store.slots.length}
                    onClick={() => store.clearAllPokemon()}
                  >
                    <Trash2 size={14} /> Clear all
                  </button>
                </div>
              </div>
              <div className="slots-grid">
                {Array.from({ length: 6 }).map((_, index) => (
                  <Slot key={index} index={index} />
                ))}
              </div>
            </section>
            <section className="builder-controls">
              <div className="card card-pad">
                <div className="section-heading">
                  <div>
                    <h2>Add a favorite</h2>
                    <p>Search the live PokéAPI species catalog.</p>
                  </div>
                  <Plus size={17} color="#197b83" />
                </div>
                <div className="picker" ref={pickerRef}>
                  <div className="picker-input-wrap">
                    <Search size={16} />
                    <input
                      aria-label="Search Pokémon"
                      value={query}
                      placeholder="Search Pokémon…"
                      onFocus={() => setOpen(true)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") setOpen(false);
                      }}
                      onChange={(event) => {
                        setQuery(event.target.value);
                        setOpen(true);
                      }}
                    />
                  </div>
                  {open && (
                    <div className="picker-list" role="listbox">
                      {matches.map((entry) => {
                        const loaded = store.catalog.find(
                          (profile) => profile.speciesId === entry.name,
                        );
                        return (
                          <button
                            key={entry.name}
                            className="picker-option"
                            role="option"
                            aria-selected={false}
                            disabled={
                              chosen.has(entry.name) ||
                              store.slots.length >= 5 ||
                              loadingSpecies === entry.name
                            }
                            onClick={() => addLivePokemon(entry)}
                          >
                            <img
                              className="picker-thumb"
                              src={sprite(
                                entry.name,
                                loaded?.spriteUrl,
                                loaded?.dexNumber ?? entry.dexNumber,
                              )}
                              alt=""
                            />
                            <span>
                              <span className="option-name">
                                {loaded?.displayName ??
                                  formatLiveName(entry.name)}
                              </span>
                              <span className="option-types">
                                {loaded?.types.filter(Boolean).join(" / ") ??
                                  "Canonical details load on select"}{" "}
                                ·{" "}
                                {chosen.has(entry.name)
                                  ? "Already added"
                                  : loadingSpecies === entry.name
                                    ? "Loading…"
                                    : "PokéAPI catalog"}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div className="generate-row">
                  <button
                    className="primary-button"
                    disabled={store.slots.length < 1 || store.slots.length > 5}
                    onClick={() => store.generate()}
                  >
                    Forge six Pokémon
                  </button>
                  {store.slots.length === 6 && (
                    <button
                      className="secondary-button"
                      onClick={() => store.another()}
                    >
                      Try another team
                    </button>
                  )}
                </div>
              </div>
              <Preferences />
            </section>
            {store.slots.length === 6 && (
              <section className="card card-pad sets-section">
                <div className="section-heading">
                  <div>
                    <h2>Complete competitive sets</h2>
                    <p>
                      Recommended packages keep their item, move, and speed plan
                      connected.
                    </p>
                  </div>
                </div>
                <div className="set-list">
                  {store.slots.map((slot) => (
                    <SetCard key={slot.speciesId} slot={slot} />
                  ))}
                </div>
              </section>
            )}
          </section>
          <aside className="analysis-rail">
            <Analysis />
            <div className="card analysis-card">
              <div className="section-heading">
                <div>
                  <h2>Showdown export</h2>
                  <p>
                    {ready
                      ? "Copy a clean team import."
                      : "Generate a valid six-Pokémon team to export."}
                  </p>
                </div>
                <Clipboard size={16} />
              </div>
              <pre className="export-preview">
                {store.slots.length
                  ? exportTeam(store.slots)
                  : "Your Showdown export will appear here."}
              </pre>
              <button
                className="primary-button export-button"
                disabled={!ready}
                onClick={copy}
              >
                {copied ? (
                  <>
                    <Check size={15} /> Copied
                  </>
                ) : (
                  <>
                    <Clipboard size={15} /> Copy team
                  </>
                )}
              </button>
            </div>
          </aside>
        </div>
      </main>
      <footer className="footer">
        VGC Forge is an unofficial fan-made tool and is not affiliated with or
        endorsed by Nintendo, Game Freak, The Pokémon Company, or Pokémon.
      </footer>
      <span aria-live="polite" className="sr-only">
        {copied ? "Team copied" : ""}
      </span>
    </div>
  );
}

function Slot({ index }: { index: number }) {
  const { slots, catalog, removePokemon, toggleLock } = useTeamStore();
  const slot = slots[index];
  if (!slot)
    return (
      <div className="slot empty">
        <span className="slot-number">0{index + 1}</span>
        <div className="slot-empty-icon">
          <Plus size={17} />
        </div>
        <span className="slot-name">Open slot</span>
      </div>
    );
  const profile =
    catalog.find((entry) => entry.speciesId === slot.speciesId) ??
    profileById[slot.speciesId];
  return (
    <div className="slot">
      <span className="slot-number">0{index + 1}</span>
      <img
        className="slot-art"
        src={sprite(slot.speciesId, profile.spriteUrl, profile.dexNumber)}
        alt={`${profile.displayName} artwork`}
      />
      <div>
        <div className="slot-name">{profile.displayName}</div>
        <div className="slot-type">
          {profile.types.filter(Boolean).join(" / ")}
        </div>
        <div className="role-row">
          {profile.roles.slice(0, 2).map((role) => (
            <span key={role} className="role-badge">
              {role}
            </span>
          ))}
        </div>
      </div>
      <div className="slot-actions">
        <span className="lock-state">
          {slot.locked ? <Lock size={11} /> : <Unlock size={11} />}
          {slot.locked ? "Locked" : "Open"}
        </span>
        <span>
          <button
            className="icon-button"
            aria-label="Toggle lock"
            onClick={() => toggleLock(index)}
          >
            {slot.locked ? <Unlock size={13} /> : <Lock size={13} />}
          </button>
          <button
            className="icon-button"
            aria-label={`Remove ${profile.displayName}`}
            onClick={() => removePokemon(index)}
          >
            <Trash2 size={13} />
          </button>
        </span>
      </div>
    </div>
  );
}

function Preferences() {
  const { preferences, setPreferences } = useTeamStore();
  return (
    <div className="card card-pad">
      <div className="section-heading">
        <div>
          <h2>Build preferences</h2>
          <p>Influence scoring without blocking a team.</p>
        </div>
      </div>
      <div className="preference-grid">
        <label className="field">
          Playstyle
          <select
            value={preferences.playstyle}
            onChange={(event) =>
              setPreferences({
                playstyle: event.target.value as typeof preferences.playstyle,
              })
            }
          >
            <option>No preference</option>
            <option>Balance</option>
            <option>Hyper offense</option>
            <option>Bulky offense</option>
            <option>Trick Room</option>
            <option>Weather</option>
          </select>
        </label>
        <label className="field">
          Speed mode
          <select
            value={preferences.speedMode}
            onChange={(event) =>
              setPreferences({
                speedMode: event.target.value as typeof preferences.speedMode,
              })
            }
          >
            <option>Automatic</option>
            <option>Fast</option>
            <option>Trick Room</option>
            <option>Mixed</option>
          </select>
        </label>
        <label className="field">
          Risk
          <select
            value={preferences.risk}
            onChange={(event) =>
              setPreferences({
                risk: event.target.value as typeof preferences.risk,
              })
            }
          >
            <option>Consistent</option>
            <option>Flexible</option>
            <option>Aggressive</option>
          </select>
        </label>
      </div>
    </div>
  );
}

function SetCard({ slot }: { slot: import("@/types/domain").TeamSlot }) {
  const profile =
      useTeamStore((state) =>
        state.catalog.find((entry) => entry.speciesId === slot.speciesId),
      ) ?? profileById[slot.speciesId],
    set = slot.set;
  return (
    <article className="set-card">
      <div className="set-top">
        <div>
          <h3>{profile.displayName}</h3>
          <p>
            {slot.origin === "selected"
              ? "Your selected core"
              : "Recommended teammate"}
          </p>
        </div>
        <span className="confidence">{set.confidence}</span>
      </div>
      <div className="set-meta">
        <span>
          Item<strong>{set.item}</strong>
        </span>
        <span>
          Ability<strong>{set.ability}</strong>
        </span>
        <span>
          Tera<strong>{set.teraType}</strong>
        </span>
        <span>
          Nature<strong>{set.nature}</strong>
        </span>
      </div>
      <div className="moves">
        {set.moves.map((move) => (
          <span className="move" key={move}>
            {move}
          </span>
        ))}
      </div>
      <div className="set-reason">
        {slot.breakdown?.reasons[0] ?? set.notes[0]}
      </div>
      {slot.breakdown?.cautions[0] && (
        <div className="set-reason caution">{slot.breakdown.cautions[0]}</div>
      )}
    </article>
  );
}

function formatLiveName(value: string) {
  return value
    .split("-")
    .map((part) => (part ? `${part[0].toUpperCase()}${part.slice(1)}` : part))
    .join(" ");
}

function Analysis() {
  const { analysis } = useTeamStore();
  if (!analysis)
    return (
      <div className="card analysis-card">
        <h2>Team analysis</h2>
        <p className="subline">
          Forge a team to see role coverage, shared weaknesses, and your game
          plan.
        </p>
      </div>
    );
  return (
    <>
      <div className="card analysis-card">
        <h2>Role coverage</h2>
        {analysis.roleCoverage.map((item) => (
          <div className="role-check" key={item.label}>
            <span className={`role-icon ${item.status}`}>
              {item.status === "covered"
                ? "✓"
                : item.status === "partial"
                  ? "~"
                  : "!"}
            </span>
            <span className="role-copy">
              <strong>{item.label}</strong>
              <span>{item.detail}</span>
            </span>
          </div>
        ))}
      </div>
      <div className="card analysis-card">
        <h2>Shared weaknesses</h2>
        {analysis.weaknesses.slice(0, 5).map((item) => (
          <div className="weakness-row" key={item.type}>
            <span className="type-chip">{item.type}</span>
            <span className="weak-bar">
              <i style={{ width: `${Math.min(100, item.weak * 17)}%` }} />
            </span>
            <span className="weak-count">{item.weak} weak</span>
          </div>
        ))}
      </div>
      <div className="card analysis-card">
        <h2>Game plan</h2>
        <div className="summary-box">{analysis.summary}</div>
        <div className="tag-list">
          {analysis.speedControl.map((tag) => (
            <span key={tag} className="tag">
              {tag}
            </span>
          ))}
          {analysis.priorityUsers.map((tag) => (
            <span key={tag} className="tag">
              {tag} priority
            </span>
          ))}
        </div>
      </div>
    </>
  );
}
