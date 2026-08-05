# VGC Forge

VGC Forge is an unofficial, evidence-backed Pokémon VGC training platform. The production path currently targets **Pokémon Champions VGC 2026 Regulation M-B**. Choose one legal Pokémon and Forge returns a complete six-Pokémon team, coherent sets, role and weakness analysis, and a Showdown export — then gives you somewhere to practise it.

| Page           | What it is for                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------ |
| `/builder`     | Build a team around one Pokémon, with survival and offensive benchmarks on every set             |
| `/my-teams`    | The locker: notes, version history, the stored score breakdown, and a rebuildable playbook       |
| `/meta`        | Browsable usage — items, moves, spreads, teammates by lift, checks and counters                  |
| `/speed-tiers` | The level-50 speed table with Tailwind / Trick Room / Icy Wind / Scarf toggles                   |
| `/arena`       | Real Regulation M-B doubles against an AI, with a graded team-preview drill and scenario puzzles |

The generator is deterministic and explainable. It does not claim that any team is unbeatable: legality can be verified, but competitive performance depends on the metagame, play, matchup, and future rules or balance changes.

## Current data contract

- Official rules: [Play! Pokémon VGC Tournament Handbook](https://mcdn.pokemon.com/pokemon-prod/raw/upload/v1/live/static-assets/content-assets/cms2/pdf/play-pokemon/rules/play-pokemon-vgc-tournament-handbook-en.pdf)
- Current regulation context: [Pokémon Champions Regulation M-B overview](https://www.pokemon.com/us/features/pokemon-champions-regulation-m-b-double-battles-overview)
- Executable legality mirror: Pokémon Showdown's `[Gen 9 Champions] VGC 2026 Reg M-B` validator
- Competitive evidence: Smogon July 2026 high-rated Regulation M-B best-of-three chaos data (1760 cutoff, 200,850 battles)
- Storage: PostgreSQL through Drizzle ORM

The importer hashes and records every upstream source. It derives the regulation's legal roster and learnsets from the exact Showdown format, imports usage and teammate evidence transactionally, and preserves existing ready data if a network request or import fails.

## Local setup

Requires Node.js 22–25, pnpm 11+, and PostgreSQL. Full walkthrough with troubleshooting: [docs/SETUP.md](docs/SETUP.md).

```bash
pnpm install
cp .env.example .env.local
psql postgres -c "CREATE ROLE vgc_forge LOGIN PASSWORD 'vgc_forge';"
createdb -O vgc_forge vgc_forge
pnpm db:migrate
pnpm sync:champions-data
pnpm create:user --email you@example.com --password 'at-least-ten-chars'
pnpm dev
```

The default local connection in `.env.example` is `postgresql://vgc_forge:vgc_forge@localhost:5432/vgc_forge`. Set `SIGNUP_CODE` in `.env.local` to enable invite-based registration at `/sign-up`. Open [http://localhost:3000](http://localhost:3000) and sign in — only the landing page is public.

## Commands

```bash
pnpm dev                    # development server
pnpm check                  # format, lint, types, unit tests, production build
pnpm test                   # Vitest unit tests
pnpm test:e2e               # Playwright builder flow
pnpm db:generate            # generate a migration from schema changes
pnpm db:migrate             # apply database migrations
pnpm sync:champions-data    # verify and import a Champions dataset (--month, --rating, --dry-run)
pnpm sync:vgc-data -- ...   # isolated legacy/file snapshot adapter
pnpm create:user            # create an account, or --reset a password
```

The literal `/path/to/chaos.json`, `FORMAT`, and `YYYY-MM` values shown by many command examples are placeholders. For the current application, use `pnpm sync:champions-data`; it defaults to the verified URLs, format ID, month, and rating cutoff, and takes `--month` / `--rating` for a refresh.

## Documentation

- [docs/SETUP.md](docs/SETUP.md) — local development setup, verified end to end
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — data flow, module map, design invariants
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — free-tier hosting plan and monthly data refresh
- [docs/ROADMAP.md](docs/ROADMAP.md) — phased feature plan (first deploy is next)

## Architecture

- `src/db` and `drizzle/` define the normalized PostgreSQL model and migration.
- `scripts/sync-champions-data.ts` is the production Champions source adapter.
- `src/lib/competitive` normalizes evidence and builds a request snapshot.
- `src/lib/recommendations` owns scoring and deterministic beam search.
- `src/lib/validation` performs structural checks and mandatory final Pokémon Showdown validation.
- `src/app/api/vgc/pokemon` exposes the selected format's legal roster and sets.
- `src/app/api/vgc/teams/generate` generates only from a ready matching dataset.
- `src/lib/damage` reads damage out of the simulator (see below).
- `src/lib/arena` is the replay-based battle engine, AI, drills, and puzzles.

The checked-in sandbox remains available to unit tests and offline development, but it is not exposed as tournament data and is never substituted when the Champions database is unavailable.

## Damage, stats, and why not `@smogon/calc`

Pokémon Champions does not use the mainline stat formula. The installed Showdown mod replaces it outright — `HP = base + EV + 75`, everything else `base + EV + 20` with the nature applied, and **no IV or level term at all**. That is why observed spreads look like `Timid:2/0/0/32/0/32` and cap at 32 per stat rather than 252. The format also changes the base power or accuracy of two dozen moves.

A mainline damage calculator fed this data is not slightly off, it is wrong by 20–40%, which is worse than no calculator. So every number in the app — set benchmarks, the damage range on each arena move button, drill grading, puzzle scoring — is read out of the installed `pokemon-showdown` implementation of the exact format by extracting all sixteen damage rolls from its own damage pipeline. `src/lib/pokemon/stats.ts` mirrors the mod's stat formula and is tested against the simulator directly.

## The practice arena

A Showdown battle is a pure function of `(format, seed, both teams, the ordered list of choices)`, so a battle row stores exactly that and every request replays it from turn zero. No server-side session, no live stream: a battle resumes after a reload, any turn can be replayed for review, and the whole thing is unit-testable without a browser. A scenario puzzle is a pointer into a replay rather than a snapshot of field state.

The format itself is playable, so the arena is the real thing: doubles, team preview with bring-four, open team sheets, level 50. Three opponents — Random, a Coach that plays the best damage it can see and covers the obvious mistakes, and a Tournament opponent that searches a turn ahead over both sides' options and models your habits from your own choices this game. All three are pure functions of stored state, because anything else would make a replay diverge.

## Recommendation model

Candidate scoring combines conditional teammate lift, missing-role coverage, metagame coverage, defensive and offensive complementarity, coherent-set confidence, and speed control. Beam search evaluates the full six, penalizes shared weaknesses and unsupported strategies, enforces Item and Species Clauses, and accepts a final candidate only after the exact Showdown format validator passes.

Smogon chaos publishes marginal item, move, ability, and spread usage rather than fully correlated sets or game-level lead/bring choices. Forge therefore assembles compatible set packages deterministically, labels their evidence confidence, and does not invent “common bring four” statistics. Fully observed tournament/replay sets can populate the existing `observed_sets` table in a later data adapter.

The same discipline applies to practice feedback. Every line in a bring-four or lead grade is labelled `derived` — reasoning about the exact sets in front of you — except Smogon's checks-and-counters, which is genuinely `observed` encounter evidence. Nothing claims to know what opponents actually bring, because the data cannot support it.

## Documentation for contributors

- `docs/ARCHITECTURE.md` holds eleven design invariants. They are the short version of everything above; keep them true.
- New pages and API routes are closed by default and belong in the signed-out guardrail loops in `tests/e2e/my-teams.spec.ts`.
- `pnpm test:e2e` honours `PORT` if 3000 is already taken on your machine.

## Authentication

The Forge is private. Only the landing page is public; every other page — builder, locker, meta, speed tiers, arena — and every `/api/vgc/*` and `/api/pokemon/*` route requires a session, team generation included.

Accounts are first-party email and password, with no third-party provider and no new dependency: `node:crypto` scrypt hashes passwords, and sessions are random tokens stored as SHA-256 hashes in Postgres behind an httpOnly cookie. There is no JWT and no signing secret, so revoking a session means deleting its row. Registration at `/sign-up` requires the `SIGNUP_CODE` invite phrase; `pnpm create:user` seeds or resets an account directly for operators.

Signed-in users save teams to `generated_teams` alongside their score breakdown, the preferences the team was built under, and a Showdown validation snapshot; their builder preferences persist to `user_preferences` so the same account behaves the same on a phone; and their practice history lives in `battles`, `scenarios`, and `drill_attempts`. Every read and write is scoped by session user id, and a single-row lookup that belongs to someone else reads as missing rather than forbidden.

## Older games

Sword/Shield, Sun/Moon, and other historical games will appear only after each exact game/season has its own rules, legality, and competitive evidence adapter. The combined cross-game catalog can eventually cover every known species, while each tournament selector must expose only Pokémon legal in that selected format.

## Legal disclaimer

VGC Forge is an unofficial fan-made tool and is not affiliated with or endorsed by Nintendo, Game Freak, The Pokémon Company, or Pokémon. Pokémon names, artwork, and related marks belong to their respective owners. Always re-check the current official event rules before submitting a tournament team.
