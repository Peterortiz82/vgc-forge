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
CompetitiveSnapshot (in-memory, cached per dataset id)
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

If the database has no ready dataset, API routes fall back to the checked-in
sandbox snapshot (`src/data/snapshots/current.json`) loaded by
`src/lib/competitive/store.ts`. The sandbox is clearly labeled and is never
presented as tournament data.

## Module map

| Path                       | Responsibility                                                            |
| -------------------------- | ------------------------------------------------------------------------- |
| `src/app/`                 | App Router pages (`/`, `/builder`, `/my-teams`, `/sign-in`, `/sign-up`)   |
| `src/app/(auth)/`          | Sign-in / sign-up pages and their server actions                          |
| `src/app/api/vgc/*`        | Format roster, data status, generation, saved teams, preferences, PDF     |
| `src/app/api/pokemon/*`    | Thin PokeAPI proxy for sprites/details                                    |
| `src/components/builder/`  | Builder UI and team playbook rendering (client components)                |
| `src/db/`                  | Drizzle schema + postgres-js client singleton                             |
| `src/lib/auth/`            | Password hashing, session records, registration (framework-agnostic)      |
| `src/lib/user/`            | Per-user reads/writes: saved teams and stored preferences                 |
| `src/server/`              | Next-coupled session bridge: cookie handling, `currentUser`/`requireUser` |
| `drizzle/`                 | Generated SQL migrations (checked in)                                     |
| `src/lib/competitive/`     | Chaos normalization, role inference, DB → snapshot assembly               |
| `src/lib/recommendations/` | Scoring weights, beam search, team analysis (framework-agnostic)          |
| `src/lib/validation/`      | Structural checks + Showdown validator integration                        |
| `src/lib/export/`          | Showdown paste export                                                     |
| `src/lib/playbook/`        | Playbook content generation + pdf-lib rendering                           |
| `src/store/`               | Zustand persisted builder state (localStorage)                            |
| `src/types/`               | Shared domain types and zod validation schemas                            |
| `scripts/`                 | Data import adapters (Champions + legacy file) and `create-user`          |
| `tests/`                   | Vitest unit tests + Playwright e2e (`tests/e2e/`)                         |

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
   dataset id, generator version, and a `validation_results` snapshot pinned
   to the format's rules hash. Teams built from the offline fallback snapshot
   are refused rather than saved with a synthetic dataset id.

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
