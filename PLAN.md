# VGC Forge MVP plan

## Proposed structure

```text
src/app/                 Next.js App Router pages and global styling
src/components/          Builder, analysis, and export UI
src/data/                 Formats and checked-in fallback competitive snapshot
src/lib/                  Domain logic: type math, recommendations, validation, export
src/store/                Persisted Zustand builder state
src/types/                Shared domain types
scripts/                  Offline-safe competitive data synchronization adapter
tests/                    Unit and browser tests
```

## Assumptions and MVP limits

- The shipped dataset is a clearly labeled Gen 9 VGC Sandbox fallback snapshot so the app remains usable offline.
- Recommendation evidence is sample data, not a claim about current tournament usage.
- Type and structural set validation are implemented locally; official tournament legality still needs to be checked before an event.
- The generator uses deterministic greedy scoring and role/type heuristics. It is explainable, extensible, and intentionally not an optimizer or battle simulator.
- Pokémon sprites use the public PokeAPI artwork endpoint; the core app still works if images are unavailable.

## Implementation order

1. Domain types, format, seed data, and type-effectiveness utilities.
2. Recommendation, validation, analysis, and Showdown export layers.
3. Persisted builder state and responsive UI.
4. Sync adapter, documentation, and tests.
