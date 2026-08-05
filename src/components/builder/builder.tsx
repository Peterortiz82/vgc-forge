"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Clipboard,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Unlock,
} from "lucide-react";
import AppNav from "@/components/shell/app-nav";
import BenchmarkPanel from "@/components/builder/benchmarks";
import type { SetBenchmarks } from "@/lib/damage/benchmarks";
import { abilityName, itemName, moveName } from "@/lib/pokemon/names";
import { STAT_KEYS, computeStats, statLabel } from "@/lib/pokemon/stats";
import {
  activeFormat,
  formatById,
  formats,
  supportsLocalGeneration,
} from "@/data/formats";
import { profiles, profileById } from "@/data/seed";
import { exportTeam } from "@/lib/export/showdown";
import { validateTeam } from "@/lib/validation/validate-team";
import { useTeamStore } from "@/store/team-store";
import { fetchLivePokemon, PokeApiListEntry } from "@/lib/pokemon/pokeapi";
import { buildTeamPlaybook } from "@/lib/playbook/generate-playbook";
import { TeamPlaybookFeature } from "@/components/builder/team-playbook";
import { formatCount } from "@/lib/format";
import {
  CompetitiveSet,
  Preferences as BuildPreferences,
  PokemonProfile,
  TeamSlot,
  VgcFormat,
} from "@/types/domain";

type CatalogEntry = PokeApiListEntry & {
  displayName?: string;
  types?: string[];
  spriteUrl?: string;
};
type ReadyDataset = {
  id: string;
  format: VgcFormat;
  month: string;
  ratingCutoff: number;
  sampleSize: number;
  status: "ready";
  importedAt: string;
};
type GenerationSummary = {
  archetype: string;
  confidence: { score: number; label: string };
  dataSource: { month: string; ratingCutoff: number; sampleSize: number };
  preferences: BuildPreferences;
};

const sprite = (id: string, spriteUrl?: string, dexNumber?: number) =>
  spriteUrl ??
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${dexNumber ?? profileById[id]?.dexNumber}.png`;
const fallbackSprite = (id: string, dexNumber?: number) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${dexNumber ?? profileById[id]?.dexNumber}.png`;

// The builder is behind authentication, so an email is always available.
export default function Builder({ userEmail }: { userEmail: string }) {
  const store = useTeamStore();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<{
    saved?: boolean;
    error?: string;
  }>({});
  const [liveCatalog, setLiveCatalog] = useState<CatalogEntry[]>([]);
  const [loadingSpecies, setLoadingSpecies] = useState<string>();
  const [catalogStatus, setCatalogStatus] = useState(
    "Loading verified Champions roster…",
  );
  const [importedFormats, setImportedFormats] = useState<VgcFormat[]>([]);
  const [readyDatasets, setReadyDatasets] = useState<ReadyDataset[]>([]);
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string>();
  const [generationSummary, setGenerationSummary] =
    useState<GenerationSummary>();
  const [benchmarks, setBenchmarks] = useState<Record<string, SetBenchmarks>>(
    {},
  );
  const [benchmarksLoading, setBenchmarksLoading] = useState(false);
  const generationSequence = useRef(0);
  const benchmarkSequence = useRef(0);
  const lastGeneratedPreferences = useRef<string | undefined>(undefined);
  const availableFormats = useMemo(
    () => [
      ...formats.map(
        (format) =>
          importedFormats.find((imported) => imported.id === format.id) ??
          format,
      ),
      ...importedFormats.filter(
        (option) => !formats.some((format) => format.id === option.id),
      ),
    ],
    [importedFormats],
  );
  const format =
    availableFormats.find((option) => option.id === store.formatId) ??
    formatById[store.formatId] ??
    activeFormat;
  const imported = importedFormats.some((option) => option.id === format.id);
  const canGenerate = supportsLocalGeneration(format) || imported;
  const activeDataset = readyDatasets.find(
    (dataset) => dataset.format.id === format.id,
  );
  const pickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    fetch("/api/vgc/data-status")
      .then((response) => (response.ok ? response.json() : undefined))
      .then(async (payload?: { datasets?: ReadyDataset[] }) => {
        const datasets = (payload?.datasets ?? []).filter(
          (dataset) => dataset.status === "ready",
        );
        setReadyDatasets(datasets);
        setImportedFormats(
          datasets.map((dataset) => ({
            ...dataset.format,
            datasetStatus: "ready" as const,
          })),
        );
        const current = datasets.find(
          (dataset) => dataset.format.id === activeFormat.id,
        );
        if (!current) {
          setCatalogStatus("Verified Champions data is unavailable");
          return;
        }
        const response = await fetch(
          `/api/vgc/pokemon?format=${encodeURIComponent(current.format.id)}`,
        );
        if (!response.ok) throw new Error("Legal roster unavailable");
        const roster = (await response.json()) as { pokemon: CatalogEntry[] };
        setLiveCatalog(roster.pokemon);
        setCatalogStatus(
          `${roster.pokemon.length} legal species and forms · Champions M-B`,
        );
      })
      .catch(() => {
        setImportedFormats([]);
        setReadyDatasets([]);
        setCatalogStatus("Verified Champions data is unavailable");
      });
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
              (entry.displayName ?? entry.name.replaceAll("-", " "))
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
              displayName: profile.displayName,
              types: profile.types.filter(Boolean) as string[],
              spriteUrl: profile.spriteUrl,
            })),
    [liveCatalog, query],
  );
  const issues = validateTeam(store.slots, format, store.catalog);
  const ready =
    store.slots.length === 6 &&
    !issues.some((issue) => issue.severity === "error");
  const playbook = useMemo(
    () =>
      ready && store.analysis
        ? buildTeamPlaybook({
            slots: store.slots,
            preferences: store.preferences,
            catalog: store.catalog,
            analysis: store.analysis,
            format,
            evidence: activeDataset
              ? {
                  month: activeDataset.month,
                  ratingCutoff: activeDataset.ratingCutoff,
                  sampleSize: activeDataset.sampleSize,
                  label: "Smogon high-rated best-of-three usage",
                }
              : undefined,
          })
        : undefined,
    [
      activeDataset,
      format,
      ready,
      store.analysis,
      store.catalog,
      store.preferences,
      store.slots,
    ],
  );
  const copy = async () => {
    if (!ready) return;
    await navigator.clipboard.writeText(exportTeam(store.slots));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };
  const addLivePokemon = async (entry: CatalogEntry) => {
    const maximumFavorites = imported ? 1 : 5;
    if (
      chosen.has(entry.name) ||
      store.slots.length >= maximumFavorites ||
      loadingSpecies
    )
      return;
    setLoadingSpecies(entry.name);
    try {
      const live = imported
        ? await fetch(
            `/api/vgc/pokemon?format=${encodeURIComponent(format.id)}&pokemon=${encodeURIComponent(entry.name)}`,
          ).then(async (response) => {
            const payload = (await response.json()) as {
              error?: string;
              profile?: PokemonProfile;
              set?: CompetitiveSet;
            };
            if (!response.ok || !payload.profile || !payload.set)
              throw new Error(payload.error ?? "Competitive set unavailable");
            return { profile: payload.profile, set: payload.set };
          })
        : await fetchLivePokemon(entry.name);
      store.addPokemon(live.profile, live.set);
    } catch {
      const fallback = imported ? undefined : profileById[entry.name];
      if (fallback) {
        const template = store.catalogSets[fallback.setTemplateIds[0]];
        if (template) store.addPokemon(fallback, template);
      }
      setCatalogStatus("Could not load that Pokémon's verified format data");
    } finally {
      setLoadingSpecies(undefined);
      setQuery("");
      setOpen(false);
    }
  };
  const forge = async () => {
    const sequence = ++generationSequence.current;
    const selectedPreferences = { ...store.preferences };
    const selectedPreferenceKey = JSON.stringify(selectedPreferences);
    setGenerationError(undefined);
    if (supportsLocalGeneration(format)) {
      store.generate();
      return;
    }
    const favorites = store.slots.filter((slot) => slot.origin === "selected");
    if (favorites.length !== 1) {
      setGenerationError(
        "Choose exactly one legal Pokémon as the team anchor, then forge again.",
      );
      return;
    }
    setGenerating(true);
    try {
      const response = await fetch("/api/vgc/teams/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          pokemon: favorites[0].speciesId,
          format: format.id,
          mode: "balanced",
          preferences: selectedPreferences,
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        team?: (TeamSlot & { profile: PokemonProfile })[];
        archetype?: string;
        confidence?: GenerationSummary["confidence"];
        dataSource?: GenerationSummary["dataSource"];
        preferences?: BuildPreferences;
      };
      if (!response.ok || !payload.team)
        throw new Error(payload.error ?? "No legal team could be generated.");
      if (sequence !== generationSequence.current) return;
      lastGeneratedPreferences.current = selectedPreferenceKey;
      store.replaceGenerated(
        payload.team,
        payload.team.map((slot) => slot.profile),
      );
      if (
        payload.archetype &&
        payload.confidence &&
        payload.dataSource &&
        payload.preferences
      )
        setGenerationSummary({
          archetype: payload.archetype,
          confidence: payload.confidence,
          dataSource: payload.dataSource,
          preferences: payload.preferences,
        });
    } catch (error) {
      if (sequence !== generationSequence.current) return;
      setGenerationError(
        error instanceof Error ? error.message : "Team generation failed.",
      );
    } finally {
      if (sequence === generationSequence.current) setGenerating(false);
    }
  };
  const anchorSpeciesId = store.slots.find(
    (slot) => slot.origin === "selected",
  )?.speciesId;
  const canSave = Boolean(imported && ready && anchorSpeciesId && !saving);
  const saveTeam = async () => {
    if (!canSave || !anchorSpeciesId) return;
    setSaving(true);
    setSaveState({});
    try {
      const response = await fetch("/api/vgc/teams", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          pokemon: anchorSpeciesId,
          format: format.id,
          mode: "balanced",
          preferences: store.preferences,
          // Carries hand-edited sets through; the server re-derives scores,
          // dataset provenance and legality regardless.
          slots: store.slots.map((slot) => ({
            speciesId: slot.speciesId,
            set: slot.set,
          })),
        }),
      });
      const payload = (await response.json().catch(() => undefined)) as
        { error?: string } | undefined;
      if (!response.ok)
        throw new Error(payload?.error ?? "Could not save this team.");
      setSaveState({ saved: true });
    } catch (error) {
      setSaveState({
        error:
          error instanceof Error ? error.message : "Could not save this team.",
      });
    } finally {
      setSaving(false);
    }
  };
  const preferenceKey = JSON.stringify(store.preferences);
  const serverPreferencesLoaded = useRef(false);
  const forgeRef = useRef<() => Promise<void>>(forge);
  forgeRef.current = forge;
  useEffect(() => {
    if (!imported || store.slots.length !== 6) return;
    if (lastGeneratedPreferences.current === undefined) {
      lastGeneratedPreferences.current = preferenceKey;
      return;
    }
    if (lastGeneratedPreferences.current === preferenceKey || generating)
      return;
    setGenerationSummary(undefined);
    const timeout = window.setTimeout(() => void forgeRef.current(), 300);
    return () => window.clearTimeout(timeout);
  }, [generating, imported, preferenceKey, store.slots.length]);
  useEffect(() => {
    if (store.slots.length !== 6) setGenerationSummary(undefined);
  }, [store.slots.length]);
  // Restored slots arrive without their profiles, because the catalog is no
  // longer written to localStorage. Fetch just the missing ones.
  useEffect(() => {
    if (!store.hydrated || !imported) return;
    const known = new Set(store.catalog.map((profile) => profile.speciesId));
    const missing = [
      ...new Set(
        store.slots
          .map((slot) => slot.speciesId)
          .filter((speciesId) => !known.has(speciesId)),
      ),
    ];
    if (!missing.length) return;
    let cancelled = false;
    void Promise.all(
      missing.map(async (speciesId) => {
        const response = await fetch(
          `/api/vgc/pokemon?format=${encodeURIComponent(format.id)}&pokemon=${encodeURIComponent(speciesId)}`,
        );
        if (!response.ok) return;
        const payload = (await response.json()) as {
          profile?: PokemonProfile;
          set?: CompetitiveSet;
        };
        if (cancelled || !payload.profile || !payload.set) return;
        store.hydrateCatalog(payload.profile, payload.set);
      }),
    );
    return () => {
      cancelled = true;
    };
    // store methods are stable; re-running on catalog identity would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.hydrated, imported, format.id, store.slots]);
  // Preferences live in Postgres so the same account behaves the same on every
  // device. The server copy wins once on load.
  useEffect(() => {
    let cancelled = false;
    void fetch("/api/vgc/preferences")
      .then((response) => (response.ok ? response.json() : undefined))
      .then((payload?: { preferences?: { settings?: BuildPreferences } }) => {
        if (cancelled || !payload?.preferences?.settings) return;
        store.applyServerPreferences(payload.preferences.settings);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) serverPreferencesLoaded.current = true;
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userEmail]);
  useEffect(() => {
    if (!serverPreferencesLoaded.current) return;
    const timeout = window.setTimeout(() => {
      void fetch("/api/vgc/preferences", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          defaultFormatId: null,
          settings: store.preferences,
        }),
      }).catch(() => undefined);
    }, 600);
    return () => window.clearTimeout(timeout);
  }, [preferenceKey, store.preferences]);
  useEffect(() => {
    setSaveState({});
  }, [preferenceKey, store.slots]);
  // Damage benchmarks are computed by the simulator on the server, so they are
  // fetched rather than derived. Keyed on the exact sets, so a hand-edited item
  // or spread recalculates. A sequence guard drops responses for a team the user
  // has already moved on from.
  const slotSignature = useMemo(
    () =>
      store.slots
        .map((slot) =>
          [
            slot.speciesId,
            slot.set.item,
            slot.set.ability,
            slot.set.nature,
            slot.set.teraType ?? "",
            Object.values(slot.set.evs).join("."),
            slot.set.moves.join("/"),
          ].join(":"),
        )
        .join("|"),
    [store.slots],
  );
  useEffect(() => {
    if (!imported || !store.slots.length) {
      setBenchmarks({});
      setBenchmarksLoading(false);
      return;
    }
    const sequence = (benchmarkSequence.current += 1);
    setBenchmarksLoading(true);
    void fetch("/api/vgc/benchmarks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        format: format.id,
        limit: 3,
        slots: store.slots.map((slot) => ({
          speciesId: slot.speciesId,
          set: {
            ability: slot.set.ability,
            item: slot.set.item,
            nature: slot.set.nature,
            teraType: slot.set.teraType,
            evs: slot.set.evs,
            moves: slot.set.moves,
          },
        })),
      }),
    })
      .then((response) => (response.ok ? response.json() : undefined))
      .then((payload?: { benchmarks?: Record<string, SetBenchmarks> }) => {
        if (sequence !== benchmarkSequence.current) return;
        setBenchmarks(payload?.benchmarks ?? {});
      })
      .catch(() => {
        if (sequence === benchmarkSequence.current) setBenchmarks({});
      })
      .finally(() => {
        if (sequence === benchmarkSequence.current) setBenchmarksLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotSignature, format.id, imported]);
  return (
    <div className="app-shell">
      <AppNav email={userEmail}>
        <span className="header-meta">{catalogStatus}</span>
        <button className="button-ghost" onClick={() => store.reset()}>
          <RotateCcw size={14} />
          Reset team
        </button>
      </AppNav>
      <main className="builder-wrap">
        <div className="page-intro">
          <div>
            <p className="eyebrow">TEAM LAB · {format.game}</p>
            <h1>Build your game plan.</h1>
            <p>
              Choose one legal Pokémon. Forge builds and validates a complete
              tournament team around it.
            </p>
          </div>
          <span className="status-pill">
            {activeDataset ? "Verified data ready" : "Data unavailable"}
          </span>
        </div>
        <div className="announce">
          <strong>{format.name}</strong> uses the official tournament rules,
          Pokémon Showdown legality validation, and{" "}
          {activeDataset
            ? `${formatCount(activeDataset.sampleSize)} high-rated best-of-three battles from ${activeDataset.month} at the ${activeDataset.ratingCutoff} cutoff.`
            : "requires a successful verified database import before generation."}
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
                <div className="section-heading format-heading">
                  <div>
                    <h2>Game and tournament format</h2>
                    <p>{format.rulesetLabel}</p>
                  </div>
                </div>
                <label className="field format-select">
                  Game / format
                  <select
                    aria-label="Game and tournament format"
                    value={format.id}
                    onChange={(event) => store.setFormatId(event.target.value)}
                  >
                    {availableFormats.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                        {option.datasetStatus === "ready" ? " — ready" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                {!canGenerate && (
                  <div className="format-notice" role="status">
                    The verified Champions database is not ready. Apply the
                    migration and run <code>pnpm sync:champions-data</code>;
                    Forge will not substitute sample data.
                  </div>
                )}
                <div className="section-heading">
                  <div>
                    <h2>Add a favorite</h2>
                    <p>Search the regulation&apos;s verified legal roster.</p>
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
                              store.slots.length >= (imported ? 1 : 5) ||
                              loadingSpecies === entry.name
                            }
                            onClick={() => addLivePokemon(entry)}
                          >
                            <img
                              className="picker-thumb"
                              src={sprite(
                                entry.name,
                                entry.spriteUrl ?? loaded?.spriteUrl,
                                loaded?.dexNumber ?? entry.dexNumber,
                              )}
                              onError={(event) => {
                                event.currentTarget.src = fallbackSprite(
                                  entry.name,
                                  loaded?.dexNumber ?? entry.dexNumber,
                                );
                              }}
                              alt=""
                            />
                            <span>
                              <span className="option-name">
                                {entry.displayName ??
                                  loaded?.displayName ??
                                  formatLiveName(entry.name)}
                              </span>
                              <span className="option-types">
                                {entry.types?.filter(Boolean).join(" / ") ??
                                  loaded?.types.filter(Boolean).join(" / ") ??
                                  "Format details load on select"}{" "}
                                ·{" "}
                                {chosen.has(entry.name)
                                  ? "Already added"
                                  : loadingSpecies === entry.name
                                    ? "Loading…"
                                    : "Legal in this regulation"}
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
                    disabled={
                      !canGenerate ||
                      generating ||
                      store.slots.length < 1 ||
                      store.slots.length > 5
                    }
                    onClick={forge}
                  >
                    {generating
                      ? "Forging…"
                      : canGenerate
                        ? "Forge six Pokémon"
                        : "Verified data unavailable"}
                  </button>
                </div>
                {generationError && (
                  <div className="format-notice" role="alert">
                    {generationError}
                  </div>
                )}
              </div>
              <Preferences />
            </section>
            {generationSummary && (
              <div className="format-notice generation-summary" role="status">
                <strong>Current build: {generationSummary.archetype}</strong>
                <span>
                  {generationSummary.confidence.label} (
                  {generationSummary.confidence.score}
                  %) · {generationSummary.dataSource.month} · recalculates when
                  preferences change
                </span>
              </div>
            )}
            {playbook && <TeamPlaybookFeature playbook={playbook} />}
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
                    <SetCard
                      key={slot.speciesId}
                      slot={slot}
                      benchmarks={benchmarks[slot.speciesId]}
                      benchmarksLoading={benchmarksLoading}
                    />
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
              <button
                className="button-ghost save-team-button"
                disabled={!canSave}
                onClick={saveTeam}
              >
                {saving ? (
                  "Saving…"
                ) : saveState.saved ? (
                  <>
                    <Check size={15} /> Saved to My teams
                  </>
                ) : (
                  <>
                    <Save size={15} /> Save team
                  </>
                )}
              </button>
              {saveState.error && (
                <p className="save-team-error" role="alert">
                  {saveState.error}
                </p>
              )}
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

const speciesLabel = (speciesId: string) =>
  speciesId
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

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
  // A slot restored from localStorage can briefly outrun its profile, which
  // the builder refetches on mount. Render from what the slot itself knows
  // until then, rather than crashing the tree on a missing profile.
  const known =
    catalog.find((entry) => entry.speciesId === slot.speciesId) ??
    profileById[slot.speciesId];
  const profile = {
    displayName: known?.displayName ?? speciesLabel(slot.speciesId),
    spriteUrl: known?.spriteUrl,
    dexNumber: known?.dexNumber,
    types: known?.types.filter(Boolean) ?? [],
    roles: known?.roles ?? slot.set.roles ?? [],
  };
  return (
    <div className="slot">
      <span className="slot-number">0{index + 1}</span>
      <img
        className="slot-art"
        src={sprite(slot.speciesId, profile.spriteUrl, profile.dexNumber)}
        onError={(event) => {
          event.currentTarget.src = fallbackSprite(
            slot.speciesId,
            profile.dexNumber,
          );
        }}
        alt={`${profile.displayName} artwork`}
      />
      <div>
        <div className="slot-name">{profile.displayName}</div>
        <div className="slot-type">{profile.types.join(" / ")}</div>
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
          <p>
            These settings change backend scoring and regenerate a completed
            team automatically.
          </p>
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

function SetCard({
  slot,
  benchmarks,
  benchmarksLoading,
}: {
  slot: import("@/types/domain").TeamSlot;
  benchmarks?: SetBenchmarks;
  benchmarksLoading?: boolean;
}) {
  // As in Slot: a persisted slot may render before its profile is refetched.
  const live = useTeamStore((state) =>
      state.catalog.find((entry) => entry.speciesId === slot.speciesId),
    ),
    known = live ?? profileById[slot.speciesId],
    displayName = known?.displayName ?? speciesLabel(slot.speciesId),
    set = slot.set,
    // Only ever computed from a live profile. The offline seed invents base
    // stats, and printing those as final stats would be a confident lie.
    stats = live
      ? computeStats(live.baseStats, { nature: set.nature, evs: set.evs })
      : undefined;
  return (
    <article className="set-card">
      <div className="set-top">
        <div>
          <h3>{displayName}</h3>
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
          Item<strong>{itemName(set.item)}</strong>
        </span>
        <span>
          Ability<strong>{abilityName(set.ability)}</strong>
        </span>
        {set.teraType && (
          <span>
            Tera<strong>{set.teraType}</strong>
          </span>
        )}
        <span>
          Nature<strong>{set.nature}</strong>
        </span>
      </div>
      {stats && (
        <div className="stat-strip" title="Final stats in Pokémon Champions">
          {STAT_KEYS.map((key) => (
            <span key={key}>
              {statLabel(key)}
              <strong>{stats[key]}</strong>
            </span>
          ))}
        </div>
      )}
      <div className="moves">
        {set.moves.map((move) => (
          <span className="move" key={move}>
            {moveName(move)}
          </span>
        ))}
      </div>
      <div className="set-reason">
        {slot.recommendationReason ??
          slot.breakdown?.reasons[0] ??
          set.notes[0]}
      </div>
      {slot.breakdown?.cautions[0] && (
        <div className="set-reason caution">{slot.breakdown.cautions[0]}</div>
      )}
      <BenchmarkPanel benchmarks={benchmarks} loading={benchmarksLoading} />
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
