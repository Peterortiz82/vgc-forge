# VGC Forge

VGC Forge is an unofficial, evidence-backed Pokémon VGC team-building assistant. The production path currently targets **Pokémon Champions VGC 2026 Regulation M-B**. Choose one legal Pokémon and Forge returns a complete six-Pokémon team, coherent sets, role and weakness analysis, and a Showdown export.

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

The checked-in sandbox remains available to unit tests and offline development, but it is not exposed as tournament data and is never substituted when the Champions database is unavailable.

## Recommendation model

Candidate scoring combines conditional teammate lift, missing-role coverage, metagame coverage, defensive and offensive complementarity, coherent-set confidence, and speed control. Beam search evaluates the full six, penalizes shared weaknesses and unsupported strategies, enforces Item and Species Clauses, and accepts a final candidate only after the exact Showdown format validator passes.

Smogon chaos publishes marginal item, move, ability, and spread usage rather than fully correlated sets or game-level lead/bring choices. Forge therefore assembles compatible set packages deterministically, labels their evidence confidence, and does not invent “common bring four” statistics. Fully observed tournament/replay sets can populate the existing `observed_sets` table in a later data adapter.

## Authentication

The Forge is private. Only the landing page is public; the builder, the team locker, and every `/api/vgc/*` and `/api/pokemon/*` route require a session, team generation included.

Accounts are first-party email and password, with no third-party provider and no new dependency: `node:crypto` scrypt hashes passwords, and sessions are random tokens stored as SHA-256 hashes in Postgres behind an httpOnly cookie. There is no JWT and no signing secret, so revoking a session means deleting its row. Registration at `/sign-up` requires the `SIGNUP_CODE` invite phrase; `pnpm create:user` seeds or resets an account directly for operators.

Signed-in users save teams to `generated_teams` alongside their score breakdown and a Showdown validation snapshot, and their builder preferences persist to `user_preferences` so the same account behaves the same on a phone. Every read and write is scoped by session user id.

## Older games

Sword/Shield, Sun/Moon, and other historical games will appear only after each exact game/season has its own rules, legality, and competitive evidence adapter. The combined cross-game catalog can eventually cover every known species, while each tournament selector must expose only Pokémon legal in that selected format.

## Legal disclaimer

VGC Forge is an unofficial fan-made tool and is not affiliated with or endorsed by Nintendo, Game Freak, The Pokémon Company, or Pokémon. Pokémon names, artwork, and related marks belong to their respective owners. Always re-check the current official event rules before submitting a tournament team.
