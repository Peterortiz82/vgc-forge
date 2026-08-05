# Architecture

VGC Forge is a single Next.js 15 (App Router) application with a PostgreSQL
database. The same codebase serves the UI and the API; there is no separate
backend service.

## Data flow

```
Upstream sources (fetched by scripts/sync-champions-data.ts)
  ├─ Smogon chaos JSON      monthly high-rated ladder usage evidence
  ├─ Official rules PDF     hashed for provenance
  ├─ Official regulation    hashed for provenance
  └─ Showdown formats.ts    hashed; legality mirrored via the installed
                            pokemon-showdown package's TeamValidator
        │
        ▼  (transactional import, content-hashed, never clobbers ready data)
PostgreSQL (Drizzle ORM, schema in src/db/schema.ts)
  formats · pokemon · format_pokemon (legal roster + learnsets)
  competitive_datasets · pokemon_usage · option_usage · teammate_stats
  meta_threats · observed_sets · source_records
  users · sessions                             (first-party email + password)
  generated_teams · recommendation_scores · validation_results
  user_preferences                             (all scoped by users.id)
        │
        ▼  loadDatabaseSnapshot() (src/lib/competitive/database-snapshot.ts)
CompetitiveSnapshot (in-memory, LRU-capped per dataset id)
  profiles + deterministic "coherent set" packages assembled from marginal
  usage, labeled with evidence confidence
        │
        ▼  generateVgcTeam() (src/lib/recommendations/vgc-generator.ts)
Deterministic beam search
  teammate lift · role coverage · meta coverage · type complementarity ·
  speed control · style preferences → six-Pokémon team
        │
        ▼  mandatory final check (src/lib/validation)
pokemon-showdown TeamValidator for the exact format
        │
        ▼
API response → builder UI → playbook / PDF / Showdown export
```

Phase 2 adds three read paths off the same database, plus the arena:

```
PostgreSQL
  ├─ usage-queries.ts ──────► /meta          browsable usage, items, spreads,
  │   (targeted reads, no       explorer     teammates by lift, checks/counters
  │    usage floor)
  ├─ speed/tiers.ts ───────► /speed-tiers    level-50 speed table with
  │   (+ pokemon/stats.ts)      explorer     Tailwind / Trick Room / Icy Wind
  ├─ user/teams.ts ────────► /my-teams/[id]  stored score breakdown, legality
  │   + playbook/regenerate     locker       snapshot, versions, notes
  └─ arena/* ──────────────► /arena          real Reg M-B doubles vs AI
                                             preview drill → battle → review

damage/oracle.ts (pokemon-showdown, server-only)
  every damage number in the app: set benchmarks, arena move buttons,
  drill grading, puzzle scoring
```

If the database has no ready dataset, API routes fall back to the checked-in
sandbox snapshot (`src/data/snapshots/current.json`) loaded by
`src/lib/competitive/store.ts`. The sandbox is clearly labeled and is never
presented as tournament data.

## Module map

| Path                       | Responsibility                                                                                             |
| -------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `src/app/`                 | App Router pages (`/`, `/builder`, `/my-teams`, `/meta`, `/speed-tiers`, `/arena`, `/sign-in`, `/sign-up`) |
| `src/app/(auth)/`          | Sign-in / sign-up pages and their server actions                                                           |
| `src/app/api/vgc/*`        | Roster, data status, generation, saved teams, preferences, PDF, usage, benchmarks, arena, scenarios        |
| `src/app/api/pokemon/*`    | Thin PokeAPI proxy for sprites/details                                                                     |
| `src/components/shell/`    | `AppNav`, the single topbar every authenticated page uses                                                  |
| `src/components/builder/`  | Builder UI, team playbook rendering, damage benchmark panel                                                |
| `src/components/arena/`    | Battle field, preview drill, puzzle solver, arena setup (client)                                           |
| `src/components/meta/`     | Usage explorer (client)                                                                                    |
| `src/components/speed/`    | Speed-tier explorer (client)                                                                               |
| `src/components/teams/`    | Locker list, notes editor, saved-team playbook trigger                                                     |
| `src/db/`                  | Drizzle schema + postgres-js client singleton                                                              |
| `src/lib/auth/`            | Password hashing, session records, registration (framework-agnostic)                                       |
| `src/lib/user/`            | Per-user reads/writes: saved teams, preferences, battles, puzzles, attempts                                |
| `src/server/`              | Next-coupled session bridge: cookie handling, `currentUser`/`requireUser`                                  |
| `drizzle/`                 | Generated SQL migrations (checked in)                                                                      |
| `src/lib/competitive/`     | Chaos normalization, role inference, DB → snapshot assembly, usage queries                                 |
| `src/lib/recommendations/` | Scoring weights, beam search, team analysis (framework-agnostic)                                           |
| `src/lib/validation/`      | Structural checks + Showdown validator integration                                                         |
| `src/lib/damage/`          | Simulator-backed damage oracle, set benchmarks, memoisation (server-only)                                  |
| `src/lib/pokemon/`         | Stat formulas, type chart, display names, PokeAPI helper                                                   |
| `src/lib/speed/`           | Speed-tier table construction and outspeed comparisons                                                     |
| `src/lib/arena/`           | Replay engine, AI policy, drills, scenarios, turn loop                                                     |
| `src/lib/export/`          | Showdown paste export                                                                                      |
| `src/lib/playbook/`        | Playbook content generation, pdf-lib rendering, saved-team regeneration                                    |
| `src/lib/format.ts`        | Locale-independent date and number formatting                                                              |
| `src/store/`               | Zustand persisted builder state (localStorage)                                                             |
| `src/types/`               | Shared domain types and zod validation schemas                                                             |
| `scripts/`                 | Data import adapters (Champions + legacy file) and `create-user`                                           |
| `tests/`                   | Vitest unit tests + Playwright e2e (`tests/e2e/`)                                                          |

## Key invariants

These are deliberate design rules; keep them true when changing code.

1. **Legality is never hand-maintained.** The legal roster, learnsets, and
   final team validation all come from the installed `pokemon-showdown`
   package's implementation of the exact format
   (`gen9championsvgc2026regmb`). Updating legality = updating that package.
2. **Evidence is labeled.** Every set package carries a confidence level and
   source label. Smogon chaos publishes _marginal_ usage, not correlated
   sets, so assembled sets must not be presented as observed teams.
3. **Imports are transactional and hash-guarded.** A failed or duplicate
   import never replaces or corrupts a ready dataset.
4. **Domain logic stays out of components.** `src/lib/**` is
   framework-agnostic; React components only render state and dispatch.
5. **The generator is deterministic.** Same dataset + same request → same
   team. This keeps results explainable and testable.
6. **Only the landing page is public.** `/` is the marketing front door.
   Every other page (`/builder`, `/my-teams`) and every `/api/vgc/*` and
   `/api/pokemon/*` route requires a session — team generation included. New
   routes are closed by default: add `requireUser()` or `requireUserApi()`
   unless there is a documented reason not to.
7. **User data is always scoped by session.** Every read and write in
   `src/lib/user/**` takes `userId` as an explicit argument, and single-row
   lookups filter on both id and user id so another user's team reads as
   missing rather than forbidden. Route handlers resolve the session with
   `requireUserApi()`; `src/lib/**` never touches cookies.
8. **A saved team must be reproducible.** `generated_teams` rows carry the
   dataset id, generator version, the preferences it was built under, and a
   `validation_results` snapshot pinned to the format's rules hash. Teams built
   from the offline fallback snapshot are refused rather than saved with a
   synthetic dataset id. Anything that re-explains a saved team loads its
   snapshot with `loadSnapshotForDataset(datasetId)`, never by format — the
   format-level loader returns the _newest_ ready dataset, which would silently
   swap the evidence underneath it. A revision is a new row in the same lineage
   (`parent_team_id`, `version`) so the earlier version keeps its own score
   breakdown, validation snapshot, and dataset.
9. **Game mechanics are never hand-maintained either.** Invariant 1 covers
   legality; the same rule governs numbers. Pokémon Champions replaces the stat
   formula (`base + EV + 20`, no IVs, no level term — see
   `data/mods/champions/scripts.js`) and changes the base power or accuracy of
   two dozen moves, so a mainline damage calculator is not merely imprecise, it
   is wrong. Every damage number in the app therefore comes from the installed
   `pokemon-showdown` implementation of the exact format, read through
   `src/lib/damage/oracle.ts`. `src/lib/pokemon/stats.ts` mirrors the mod's
   formula and is tested against the simulator.
10. **A battle is its inputs, not a session.** A Showdown battle is a pure
    function of `(format, seed, both teams, the ordered choice list)`, and a
    `battles` row stores exactly that. Every request replays from turn zero.
    This is what makes a battle resumable, reviewable turn by turn, and testable
    without a browser, and it is why the AI must be a pure function of stored
    state: `src/lib/arena/policy.ts` sorts candidates with explicit tie-breaks
    and takes randomness only from a PRNG seeded off the battle. A scenario
    puzzle is a _pointer_ into a replay, never a snapshot of field state.
11. **Practice feedback is labeled like evidence.** Drill and puzzle scores are
    `derived` — reasoning about the sets actually in front of you — except
    Smogon's checks-and-counters, which is genuinely `observed`. Chaos data is
    team-level, so nothing claims to know a bring-four or lead rate; that is the
    same reason `vgc-generator.ts` hard-codes `commonBringFours: []`.

## Notable implementation details

- `next.config.mjs` marks `pokemon-showdown` as a server external package —
  it resolves format data from its own installed tree at runtime and cannot
  be statically bundled. This matters for deployment (see DEPLOYMENT.md).
- The DB snapshot is cached in-memory keyed by dataset id
  (`snapshotCache` in `database-snapshot.ts`); a new import produces a new
  dataset id, which naturally invalidates the cache.
- Browser state (current slots, preferences, seed) lives in localStorage via
  Zustand persist. The catalog and derived analysis are deliberately _not_
  persisted, so the builder refetches profiles for restored slots on mount.
- Sessions are opaque 32-byte random tokens in an httpOnly cookie; only their
  SHA-256 is stored, and expiry is filtered in SQL. There is no JWT and no
  signing secret, so revoking a session means deleting its row.
- Passwords use `node:crypto` scrypt with a per-password salt, stored as
  `scrypt$N$r$p$salt$hash` so cost parameters can be raised without
  invalidating existing credentials.
- There is no `middleware.ts`. Database-backed sessions cannot be resolved in
  the Edge runtime, so pages and route handlers guard themselves with
  `requireUser()` / `requireUserApi()`.
- Preferences are stored in `user_preferences.settings` and the server copy
  wins once on load, so an account behaves the same on every device. The
  localStorage copy is now just an offline cache of the last known values.
