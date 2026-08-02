"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  ChevronDown,
  Clipboard,
  Edit3,
  Info,
  Lock,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { profiles, profileById, setById } from "@/data/seed";
import { activeFormat } from "@/data/formats";
import { useTeamStore } from "@/store/team-store";
import { exportTeam } from "@/lib/export/showdown";
import { validateTeam } from "@/lib/validation/validate-team";
import { PokemonType, TeamSlot } from "@/types/domain";

const sprite = (id: string) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${profileById[id]?.dexNumber}.png`;
const typeLabel = (types: [PokemonType, PokemonType?]) =>
  types.filter(Boolean).join(" / ");

export default function Builder() {
  const store = useTeamStore();
  const [query, setQuery] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const selectedIds = new Set(store.slots.map((slot) => slot.speciesId));
  const filtered = useMemo(
    () =>
      profiles
        .filter(
          (p) =>
            p.displayName.toLowerCase().includes(query.toLowerCase()) ||
            p.speciesId.includes(query.toLowerCase()),
        )
        .slice(0, 10),
    [query],
  );
  const issues = validateTeam(store.slots, activeFormat);
  const hasErrors = issues.some((issue) => issue.severity === "error");
  const generated = store.slots.length === 6;
  const handleCopy = async () => {
    if (hasErrors || !generated) return;
    try {
      await navigator.clipboard.writeText(exportTeam(store.slots));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };
  if (!store.hydrated)
    return (
      <div className="app-shell">
        <div className="builder-wrap">
          <div className="card card-pad">Loading your forge…</div>
        </div>
      </div>
    );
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
          <span className="header-meta">
            Snapshot ·{" "}
            {activeFormat.id === "gen9-vgc-sandbox" ? "Aug 2026" : "Current"}
          </span>
          <select
            className="select-compact"
            aria-label="Competitive format"
            value={store.formatId}
            onChange={() => {}}
          >
            <option value={activeFormat.id}>{activeFormat.name}</option>
          </select>
          <button
            className="button-ghost"
            onClick={() => setConfirmReset(true)}
          >
            <RotateCcw size={14} />
            <span>Reset team</span>
          </button>
        </div>
      </header>
      <main className="builder-wrap">
        <div className="page-intro">
          <div>
            <p className="eyebrow">TEAM LAB · {activeFormat.game}</p>
            <h1>Build your game plan.</h1>
            <p>
              Start with the Pokémon you want to play. Forge fills the gaps with
              compatible teammates, sets, and a reason for every recommendation.
            </p>
          </div>
          <span className="status-pill">
            <span aria-hidden="true">●</span> Offline-ready dataset
          </span>
        </div>
        <div className="announce">
          <Info size={14} style={{ verticalAlign: "-3px", marginRight: 6 }} />{" "}
          This is the <strong>Gen 9 VGC Sandbox — MVP Dataset</strong>, a
          checked-in fallback snapshot. It is sample evidence, not a claim about
          the current tournament metagame.
        </div>
        <div className="workspace-grid">
          <section className="main-column">
            <section className="card card-pad">
              <div className="section-heading">
                <div>
                  <h2>Your six-slot core</h2>
                  <p>
                    Lock favorites in place. Generated teammates stay editable.
                  </p>
                </div>
                <span className="tiny-label">
                  {store.slots.length} / 6 filled
                </span>
              </div>
              <div className="slots-grid">
                {Array.from({ length: 6 }).map((_, index) => (
                  <TeamSlotCard
                    key={index}
                    slot={store.slots[index]}
                    index={index}
                    onRemove={() => store.removePokemon(index)}
                    onToggle={() => store.toggleLock(index)}
                  />
                ))}
              </div>
            </section>
            <section className="builder-controls">
              <div className="card card-pad">
                <div className="section-heading">
                  <div>
                    <h2>Add a favorite</h2>
                    <p>Choose 1–5 Pokémon to anchor the team.</p>
                  </div>
                  <Plus size={17} color="#197b83" />
                </div>
                <PokemonPicker
                  query={query}
                  setQuery={setQuery}
                  open={pickerOpen}
                  setOpen={setPickerOpen}
                  filtered={filtered}
                  selectedIds={selectedIds}
                />
                <div className="generate-row">
                  <button
                    className="primary-button"
                    disabled={store.slots.length < 1 || store.slots.length > 5}
                    onClick={() => store.generate()}
                  >
                    <Sparkles size={16} />
                    Forge six Pokémon
                  </button>
                  {generated && (
                    <button
                      className="secondary-button"
                      onClick={() => store.another()}
                    >
                      Try another team
                    </button>
                  )}
                </div>
              </div>
              <PreferencePanel />
            </section>
            {generated && (
              <section className="card card-pad sets-section">
                <div className="section-heading">
                  <div>
                    <h2>Complete competitive sets</h2>
                    <p>
                      Recommended packages stay together so item, speed, and
                      move choices keep their purpose.
                    </p>
                  </div>
                  <span className="status-pill">
                    {store.slots.filter((s) => s.origin === "selected").length}{" "}
                    locked favorites
                  </span>
                </div>
                <div className="set-list">
                  {store.slots.map((slot, index) => (
                    <SetCard
                      key={`${slot.speciesId}-${index}`}
                      slot={slot}
                      index={index}
                      onEdit={() => setEditing(index)}
                    />
                  ))}
                </div>
              </section>
            )}
          </section>
          <aside className="analysis-rail">
            <AnalysisPanel />
            <ExportPanel
              slots={store.slots}
              hasErrors={hasErrors}
              copied={copied}
              onCopy={handleCopy}
            />
            <div className="notice">
              <ShieldAlert size={15} />
              <span>
                Always verify the final import against official rules and the
                event’s active regulation.
              </span>
            </div>
          </aside>
        </div>
      </main>
      <footer className="footer">
        VGC Forge is an unofficial fan-made tool and is not affiliated with or
        endorsed by Nintendo, Game Freak, The Pokémon Company, or Pokémon.
      </footer>
      {editing !== null && store.slots[editing] && (
        <SetEditor
          index={editing}
          slot={store.slots[editing]}
          onClose={() => setEditing(null)}
        />
      )}
      {confirmReset && (
        <div className="modal-backdrop" role="presentation">
          <div
            className="modal card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-title"
          >
            <h2 id="reset-title">Reset this forge?</h2>
            <p>
              This removes your current selections, generated teammates, and
              saved preferences.
            </p>
            <div className="inline-actions">
              <button
                className="button-ghost"
                onClick={() => setConfirmReset(false)}
              >
                Keep team
              </button>
              <button
                className="primary-button danger"
                onClick={() => {
                  store.reset();
                  setConfirmReset(false);
                }}
              >
                Reset team
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TeamSlotCard({
  slot,
  index,
  onRemove,
  onToggle,
}: {
  slot?: TeamSlot;
  index: number;
  onRemove: () => void;
  onToggle: () => void;
}) {
  if (!slot)
    return (
      <div className="slot empty">
        <span className="slot-number">0{index + 1}</span>
        <div className="slot-empty-icon">
          <Plus size={17} />
        </div>
        <span className="slot-name">Open slot</span>
        <span className="slot-type">Add a favorite above</span>
      </div>
    );
  const profile = profileById[slot.speciesId];
  return (
    <div className="slot">
      <span className="slot-number">0{index + 1}</span>
      <img
        className="slot-art"
        src={sprite(slot.speciesId)}
        alt={`${profile.displayName} artwork`}
      />
      <div>
        <div className="slot-name">{profile.displayName}</div>
        <div className="slot-type">{typeLabel(profile.types)}</div>
        <div className="role-row">
          {profile.roles.slice(0, 2).map((role) => (
            <span className="role-badge" key={role}>
              {role.replace(" / Electroweb", "")}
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
            aria-label={`${slot.locked ? "Unlock" : "Lock"} ${profile.displayName}`}
            onClick={onToggle}
          >
            {slot.locked ? <Unlock size={13} /> : <Lock size={13} />}
          </button>
          <button
            className="icon-button"
            aria-label={`Remove ${profile.displayName}`}
            onClick={onRemove}
          >
            <Trash2 size={13} />
          </button>
        </span>
      </div>
    </div>
  );
}

function PokemonPicker({
  query,
  setQuery,
  open,
  setOpen,
  filtered,
  selectedIds,
}: {
  query: string;
  setQuery: (value: string) => void;
  open: boolean;
  setOpen: (value: boolean) => void;
  filtered: typeof profiles;
  selectedIds: Set<string>;
}) {
  const store = useTeamStore();
  return (
    <div className="picker">
      <div className="picker-input-wrap">
        <Search size={16} color="#94a6b4" />
        <input
          aria-label="Search Pokémon"
          placeholder="Search by name…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
          }}
        />
        <button
          className="icon-button"
          aria-label="Clear search"
          onClick={() => {
            setQuery("");
            setOpen(false);
          }}
        >
          <X size={14} />
        </button>
      </div>
      {open ? (
        <div className="picker-list" role="listbox">
          {filtered.length ? (
            filtered.map((pokemon) => (
              <PickerOption
                key={pokemon.speciesId}
                pokemon={pokemon}
                disabled={
                  selectedIds.has(pokemon.speciesId) || store.slots.length >= 5
                }
                alreadyAdded={selectedIds.has(pokemon.speciesId)}
                onChoose={() => {
                  store.addPokemon(pokemon.speciesId);
                  setQuery("");
                  setOpen(false);
                }}
              />
            ))
          ) : (
            <div className="empty-state">
              No Pokémon found in the local snapshot.
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
function PickerOption({
  pokemon,
  disabled,
  alreadyAdded,
  onChoose,
}: {
  pokemon: (typeof profiles)[number];
  disabled: boolean;
  alreadyAdded: boolean;
  onChoose: () => void;
}) {
  return (
    <button
      className="picker-option"
      role="option"
      aria-selected={alreadyAdded}
      disabled={disabled}
      onClick={onChoose}
    >
      <img className="picker-thumb" src={sprite(pokemon.speciesId)} alt="" />
      <span>
        <span className="option-name">{pokemon.displayName}</span>
        <span className="option-types">
          {typeLabel(pokemon.types)} ·{" "}
          {alreadyAdded ? "Already added" : "Legal in sandbox"}
        </span>
      </span>
    </button>
  );
}
function PreferencePanel() {
  const { preferences, setPreferences } = useTeamStore();
  return (
    <div className="card card-pad">
      <div className="section-heading">
        <div>
          <h2>Build preferences</h2>
          <p>Small nudges to the scoring model, never hard requirements.</p>
        </div>
        <ChevronDown size={16} color="#8fa0ad" />
      </div>
      <div className="preference-grid">
        <Field label="Playstyle">
          <select
            value={preferences.playstyle}
            onChange={(e) =>
              setPreferences({
                playstyle: e.target.value as typeof preferences.playstyle,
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
        </Field>
        <Field label="Speed mode">
          <select
            value={preferences.speedMode}
            onChange={(e) =>
              setPreferences({
                speedMode: e.target.value as typeof preferences.speedMode,
              })
            }
          >
            <option>Automatic</option>
            <option>Fast</option>
            <option>Trick Room</option>
            <option>Mixed</option>
          </select>
        </Field>
        <Field label="Risk preference">
          <select
            value={preferences.risk}
            onChange={(e) =>
              setPreferences({
                risk: e.target.value as typeof preferences.risk,
              })
            }
          >
            <option>Consistent</option>
            <option>Flexible</option>
            <option>Aggressive</option>
          </select>
        </Field>
        <Field label="Recommendation count">
          <select disabled>
            <option>One final team</option>
          </select>
        </Field>
      </div>
    </div>
  );
}
function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
    </div>
  );
}

function SetCard({
  slot,
  index,
  onEdit,
}: {
  slot: TeamSlot;
  index: number;
  onEdit: () => void;
}) {
  const set = slot.set;
  const profile = profileById[slot.speciesId];
  const reason =
    slot.breakdown?.reasons[0] ??
    set.notes[0] ??
    "Selected as part of your starting core.";
  const caution = slot.breakdown?.cautions[0];
  return (
    <article className="set-card">
      <div className="set-top">
        <div>
          <h3>{profile.displayName}</h3>
          <p>
            {set.name} ·{" "}
            {slot.origin === "selected" ? "Your pick" : "Recommended teammate"}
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
        <Sparkles size={14} />
        {reason}
      </div>
      {caution && (
        <div className="set-reason caution">
          <Info size={14} />
          {caution}
        </div>
      )}
      <div className="set-actions">
        <button className="button-ghost" onClick={onEdit}>
          <Edit3 size={13} /> Edit set
        </button>
      </div>
    </article>
  );
}

function AnalysisPanel() {
  const { slots, preferences, analysis } = useTeamStore();
  if (!analysis)
    return (
      <div className="card analysis-card">
        <h2>Team analysis</h2>
        <p className="subline">
          Forge a team to see role coverage, shared weaknesses, speed planning,
          and lead ideas.
        </p>
        <div className="summary-box">
          Start with one Pokémon. The engine will show its gaps before it fills
          the remaining slots.
        </div>
      </div>
    );
  return (
    <>
      <div className="card analysis-card">
        <h2>Role coverage</h2>
        <p className="subline">
          The six checks that keep a doubles team functional.
        </p>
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
        <p className="subline">
          Attacking types that hit multiple members super effectively.
        </p>
        {analysis.weaknesses.length ? (
          analysis.weaknesses.slice(0, 5).map((item) => (
            <div className="weakness-row" key={item.type}>
              <span className="type-chip">{item.type}</span>
              <span className="weak-bar">
                <i
                  style={{
                    width: `${Math.min(100, (item.weak / Math.max(1, slots.length)) * 100)}%`,
                  }}
                />
              </span>
              <span className="weak-count">
                {item.weak} weak · {item.resistant} res
              </span>
            </div>
          ))
        ) : (
          <p className="subline">
            No repeated super-effective pressure in the current snapshot.
          </p>
        )}
      </div>
      <div className="card analysis-card">
        <h2>Speed picture</h2>
        <p className="subline">
          Base-speed context only — no final-stat claims.
        </p>
        <div className="speed-box">
          <div className="speed-stat">
            <span>Fastest base</span>
            <strong>{analysis.fastest.displayName}</strong>
          </div>
          <div className="speed-stat">
            <span>Slowest base</span>
            <strong>{analysis.slowest.displayName}</strong>
          </div>
        </div>
        <div className="tag-list">
          <span className="tag">{preferences.speedMode} mode</span>
          {analysis.speedControl.map((tag) => (
            <span className="tag" key={tag}>
              {tag.replace(" setter", "")}
            </span>
          ))}
          {analysis.priorityUsers.slice(0, 2).map((tag) => (
            <span className="tag" key={tag}>
              {tag} priority
            </span>
          ))}
        </div>
      </div>
      <div className="card analysis-card">
        <h2>Game plan</h2>
        <p className="subline">
          Deterministic summary from roles and matchups.
        </p>
        <div className="summary-box">{analysis.summary}</div>
        <div style={{ marginTop: 15 }}>
          <span className="tiny-label">Suggested leads</span>
          {analysis.leads.map((lead) => (
            <div className="lead" key={lead.pair}>
              <strong>{lead.pair}</strong>
              <span>{lead.purpose}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function ExportPanel({
  slots,
  hasErrors,
  copied,
  onCopy,
}: {
  slots: TeamSlot[];
  hasErrors: boolean;
  copied: boolean;
  onCopy: () => void;
}) {
  const text = slots.length
    ? exportTeam(slots)
    : "Your Showdown export will appear here after generation.";
  return (
    <div className="card analysis-card">
      <div className="section-heading">
        <div>
          <h2>Showdown export</h2>
          <p>
            {hasErrors
              ? "Resolve validation issues before exporting."
              : "Copy a clean team import."}
          </p>
        </div>
        <Clipboard size={16} color="#197b83" />
      </div>
      <pre className="export-preview">{text}</pre>
      <button
        className="primary-button export-button"
        disabled={hasErrors || slots.length !== 6}
        onClick={onCopy}
      >
        {copied ? (
          <>
            <Check size={15} /> Copied to clipboard
          </>
        ) : (
          <>
            <Clipboard size={15} /> Copy team
          </>
        )}
      </button>
    </div>
  );
}

function SetEditor({
  index,
  slot,
  onClose,
}: {
  index: number;
  slot: TeamSlot;
  onClose: () => void;
}) {
  const { updateSet } = useTeamStore();
  const [item, setItem] = useState(slot.set.item);
  const [teraType, setTeraType] = useState(slot.set.teraType);
  const [nature, setNature] = useState(slot.set.nature);
  return (
    <div className="modal-backdrop">
      <div
        className="modal card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-title"
      >
        <div className="section-heading">
          <div>
            <p className="eyebrow">SET EDITOR</p>
            <h2 id="edit-title">{profileById[slot.speciesId].displayName}</h2>
          </div>
          <button
            className="icon-button"
            aria-label="Close editor"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>
        <div className="preference-grid">
          <Field label="Held item">
            <input value={item} onChange={(e) => setItem(e.target.value)} />
          </Field>
          <Field label="Tera type">
            <select
              value={teraType}
              onChange={(e) => setTeraType(e.target.value as PokemonType)}
            >
              {[
                "Normal",
                "Fire",
                "Water",
                "Electric",
                "Grass",
                "Ice",
                "Fighting",
                "Poison",
                "Ground",
                "Flying",
                "Psychic",
                "Bug",
                "Rock",
                "Ghost",
                "Dragon",
                "Dark",
                "Steel",
                "Fairy",
              ].map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
          </Field>
          <Field label="Nature">
            <select value={nature} onChange={(e) => setNature(e.target.value)}>
              {[
                "Adamant",
                "Modest",
                "Timid",
                "Jolly",
                "Careful",
                "Bold",
                "Quiet",
                "Sassy",
              ].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </Field>
          <Field label="EV spread">
            <input
              value={Object.values(slot.set.evs).join(" / ")}
              readOnly
              aria-label="EV spread"
            />
          </Field>
        </div>
        <p className="subline" style={{ marginTop: 14 }}>
          Changes are preserved as a customized set. Full benchmark and official
          legality checks remain outside the MVP.
        </p>
        <div className="inline-actions" style={{ justifyContent: "flex-end" }}>
          <button className="button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="primary-button"
            onClick={() => {
              updateSet(index, { item, teraType, nature });
              onClose();
            }}
          >
            Save changes
          </button>
        </div>
      </div>
    </div>
  );
}
