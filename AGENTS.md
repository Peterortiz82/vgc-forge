# VGC Forge repository guidance

## Commands

- `pnpm dev` — local development server
- `pnpm check` — format check, lint, typecheck, unit tests, and production build
- `pnpm test` — Vitest unit tests
- `pnpm test:e2e` — Playwright browser flow (requires the app running or uses `webServer`)
- `pnpm sync:vgc-data` — validate and update the checked-in snapshot through the isolated adapter

## Architecture boundaries

- `src/lib/recommendations`, `src/lib/validation`, `src/lib/export`, `src/lib/pokemon`, `src/lib/speed`, and `src/lib/arena/{policy,drills,prng,types}` are framework-agnostic domain modules.
- `src/lib/damage` and `src/lib/arena/{engine,session,scenarios}` import `pokemon-showdown` and are therefore **server-only**. It is a `serverExternalPackages` entry and cannot be bundled for the browser; anything the client needs (stat math, display names) uses `@pkmn/dex` instead.
- React components render state and dispatch actions; do not put recommendation logic directly inside components.
- `src/data` is versioned, checked-in input data. Keep format assumptions and fallback labeling here.
- `src/store` owns persisted UI state; derived analysis should be recalculated from current slots.
- Pure display helpers must not live beside database code. A client component importing one helper out of `src/lib/user/teams.ts` would drag the postgres driver into the browser bundle — that is why `teamLabel` sits in `src/lib/user/labels.ts`.

## Data conventions

- Species IDs are lowercase Showdown-style IDs; display names are separate. Use `src/lib/pokemon/names.ts` to render a move, item, or ability.
- All seeded evidence is labeled sample/fallback and must not be presented as official current usage. The offline seed's base stats are invented, so never compute stats or damage from it.
- Type effectiveness uses the canonical attacking-type -> defending-type chart in `src/lib/pokemon/type-chart.ts`.
- Stats use `src/lib/pokemon/stats.ts`, which implements the **Champions** formula (`base + EV + 20`, no IVs, no level term) rather than the mainline one.
- Format rules — level, bring size, team size — are read from the format via `pokemon-showdown`, never hardcoded.
- Dates and numbers rendered by a server component use `src/lib/format.ts`; `toLocaleDateString()` causes a hydration mismatch.

## Testing expectations

Run `pnpm check` before handoff. Add unit coverage for new scoring, validation, or export rules and keep the primary browser flow green.

Tests that touch the simulator need `// @vitest-environment node` at the top of the file, because vitest runs jsdom by default and the Showdown dex is a large native tree. Any e2e spec that saves a team should seed its own account with `tests/e2e/session.ts`, since spec files run in parallel workers and would otherwise race each other's lockers.

## Competitive data updates

Only update datasets through `pnpm sync:champions-data` (the production Postgres adapter) or, for the legacy file snapshot, a reviewed normalized change through `pnpm sync:vgc-data`. Preserve the last valid data when upstream is unavailable. Never silently replace valid data with an empty result.
