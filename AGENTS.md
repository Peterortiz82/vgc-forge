# VGC Forge repository guidance

## Commands

- `pnpm dev` — local development server
- `pnpm check` — format check, lint, typecheck, unit tests, and production build
- `pnpm test` — Vitest unit tests
- `pnpm test:e2e` — Playwright browser flow (requires the app running or uses `webServer`)
- `pnpm sync:vgc-data` — validate and update the checked-in snapshot through the isolated adapter

## Architecture boundaries

- `src/lib/recommendations`, `src/lib/validation`, `src/lib/export`, and `src/lib/pokemon` are framework-agnostic domain modules.
- React components render state and dispatch actions; do not put recommendation logic directly inside components.
- `src/data` is versioned, checked-in input data. Keep format assumptions and fallback labeling here.
- `src/store` owns persisted UI state; derived analysis should be recalculated from current slots.

## Data conventions

- Species IDs are lowercase Showdown-style IDs; display names are separate.
- All seeded evidence is labeled sample/fallback and must not be presented as official current usage.
- Type effectiveness uses the canonical attacking-type -> defending-type chart in `src/lib/pokemon/type-chart.ts`.

## Testing expectations

Run `pnpm check` before handoff. Add unit coverage for new scoring, validation, or export rules and keep the primary browser flow green.

## Competitive data updates

Only update snapshots through `pnpm sync:vgc-data` or a reviewed normalized snapshot change. Preserve the last valid snapshot when upstream data is unavailable. Never silently replace valid data with an empty result.
