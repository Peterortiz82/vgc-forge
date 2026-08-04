# Local development setup

Everything here was verified working on macOS (Apple Silicon) on 2026-08-04.

## Prerequisites

| Tool       | Version required | Notes                                              |
| ---------- | ---------------- | -------------------------------------------------- |
| Node.js    | 22.13 – 25.x     | Enforced by `engines` in `package.json`            |
| pnpm       | 11.9+            | Faster, disk-efficient npm alternative (see below) |
| PostgreSQL | 14+ (18 tested)  | Local server, e.g. `brew install postgresql@18`    |

### Getting the right Node version

The repo pins Node 24 in `.nvmrc`, but any Node 22–25 works. Two common paths:

- **mise** (installed on this machine): `mise use node@22` inside the repo, or
  prefix commands with `mise x node@22 --`, e.g. `mise x node@22 -- pnpm dev`.
- **nvm**: `nvm install 24 && nvm use`.

If you see `ERR_UNKNOWN_BUILTIN_MODULE: node:sqlite` from pnpm, your shell is
on Node 20 or older — switch versions first.

### What is pnpm?

pnpm is a drop-in replacement for npm that stores each package once globally
and hard-links it into projects. It is a mainstream, well-maintained choice
(used by Next.js itself, Vite, and most large TypeScript monorepos). Commands
mirror npm: `pnpm install`, `pnpm run dev`, `pnpm add <pkg>`.

## First-time setup

```bash
# 1. Install dependencies
pnpm install

# 2. Configure environment
cp .env.example .env.local

# 3. Create the database role and database
#    (.env.example expects role vgc_forge / password vgc_forge)
psql postgres -c "CREATE ROLE vgc_forge LOGIN PASSWORD 'vgc_forge';"
createdb -O vgc_forge vgc_forge

# 4. Create tables
pnpm db:migrate

# 5. Import the current competitive dataset (fetches from smogon.com,
#    pokemon.com, and GitHub — takes a minute or two)
pnpm sync:champions-data

# 6. Run the app
pnpm dev
```

Open <http://localhost:3000>.

`pnpm sync:champions-data` and `pnpm sync:vgc-data` load `.env.local`
automatically (via `tsx --env-file-if-exists`). Next.js and drizzle-kit load
it on their own.

## Everyday commands

```bash
pnpm dev                    # development server (Turbopack)
pnpm check                  # format check + lint + typecheck + unit tests + prod build
pnpm test                   # Vitest unit tests only
pnpm test:e2e               # Playwright browser flow
pnpm db:generate            # generate a migration after editing src/db/schema.ts
pnpm db:migrate             # apply pending migrations
pnpm sync:champions-data    # re-import / refresh the competitive dataset
```

Run `pnpm check` before committing; it is the same gate CI would run.

## Refreshing competitive data

Smogon publishes new usage statistics monthly. To move to a new month, edit
the constants at the top of `scripts/sync-champions-data.ts` (`MONTH`, and
`RATING` if the cutoff changed), then run `pnpm sync:champions-data`. Imports
are transactional and content-hashed: re-running with unchanged data is a
no-op, and a failed import never destroys the previous ready dataset.

## Troubleshooting

- **"DATABASE_URL is required"** — `.env.local` is missing; copy it from
  `.env.example`.
- **"database \"vgc_forge\" does not exist"** — run step 3 above.
- **Generator returns 503 / "dataset not ready"** — migrations ran but no
  import has succeeded yet; run `pnpm sync:champions-data`.
- **Playwright fails to launch** — run `pnpm exec playwright install chromium`
  once.
