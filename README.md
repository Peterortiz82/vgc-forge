# VGC Forge

VGC Forge is an unofficial, explainable competitive Pokémon team-building assistant. Choose one to five Pokémon, set a preferred playstyle, and forge a six-Pokémon team with complete sample sets, team-role analysis, shared weaknesses, suggested leads, and Pokémon Showdown export.

## Screenshot

The `/builder` route is the primary responsive experience. Add a screenshot here after the first product capture.

## Features

- PokéAPI-backed searchable Pokémon picker with canonical type/base-stat details, sprites, duplicate prevention, and locked favorites.
- Deterministic greedy recommendation engine with role, type, speed, style, partner evidence, redundancy, shared-weakness, and item-clause scoring.
- Explainable recommendation reasons and cautions for every generated teammate.
- Full sample sets: item, ability, Tera type, nature, EVs, IVs, and four moves.
- Role checklist, type-based weakness matrix, speed picture, game-plan summary, and up to three suggested leads.
- Set editor for item, Tera type, nature, and preserved customization state.
- Copyable Pokémon Showdown export with validation blocking errors.
- Versioned Zustand persistence so the current team survives refreshes without an account or database.

## Local setup

Requires Node.js 24 LTS (or Node 22 LTS) and pnpm 11+. Then:

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

## Commands

```bash
pnpm dev             # development server
pnpm build           # production build
pnpm start           # production server
pnpm lint            # ESLint
pnpm typecheck       # strict TypeScript check
pnpm test            # Vitest unit tests
pnpm test:e2e        # Playwright primary browser flow
pnpm format          # Prettier write
pnpm format:check    # Prettier check
pnpm sync:vgc-data   # validate the isolated checked-in snapshot adapter
pnpm check           # format, lint, typecheck, tests, build
```

## Data architecture

Format configuration lives in `src/data/formats`. The checked-in normalized fallback snapshot is represented by the typed seed profiles, set templates, and evidence in `src/data/seed.ts`, with a stable pointer at `src/data/snapshots/current.json`. `scripts/sync-vgc-data.ts` is an isolated adapter boundary. It validates and writes a non-empty snapshot while preserving the app’s offline functionality; upstream usage synchronization is intentionally not required to run the MVP.

The Pokémon catalog is loaded through the app’s cached PokeAPI proxy. Details are fetched on selection and normalized into the domain profile used by analysis and generation. PokeAPI provides canonical Pokémon metadata, not VGC usage, teammate evidence, or regulation-specific competitive sets, so the app retains a clearly labeled offline competitive fallback for those fields. The public sprite source is PokeAPI’s official artwork.

## Recommendation scoring

The generator recalculates the team after each greedy addition. Scores are centralized in `src/lib/recommendations/weights.ts` and consider role coverage, defensive synergy through the type chart, offensive coverage, playstyle, speed mode, common-partner evidence, useful resistances, redundancy, shared weaknesses, strategy conflicts, and item conflicts. Popularity is evidence rather than a complete recommendation. Ties use stable dex ordering and the alternative action advances a deterministic seed.

## Confidence labels

The included sets are labeled `sample`. If a future normalized data sync provides source-backed evidence, templates can use `low`, `medium`, or `high` confidence plus source attribution and date. The UI avoids calling any recommendation objectively “best.”

## Known MVP limitations

- The dataset is an offline fallback sandbox and not a verified current regulation snapshot. Regulations and metagames change.
- Structural validation covers clauses, EV limits, move count, and obvious set constraints. It is not official tournament legality certification or a full regulation-level learnset validator.
- Sprite artwork is loaded from a public source and may be unavailable offline; the core data and generation flow remain local.
- The set editor is intentionally compact and currently focuses on common fields; full move/EV/IV searchable editing is a future iteration.
- No accounts, sharing, database, damage calculator, battle simulator, scraping at runtime, or LLM dependency.

Always verify a final team against official rules before entering an event. Competitive recommendations are not guaranteed to be optimal.

## Legal disclaimer

VGC Forge is an unofficial fan-made tool and is not affiliated with or endorsed by Nintendo, Game Freak, The Pokémon Company, or Pokémon. Pokémon names, sprites, and related marks belong to their respective owners.

## Roadmap

1. Connect a reviewed monthly Showdown/VGC snapshot through the isolated sync adapter.
2. Expand validated learnsets and official format legality checks.
3. Add richer benchmark-aware EV editing and matchup notes.
4. Add save/share flows only after the local-first MVP is stable.
