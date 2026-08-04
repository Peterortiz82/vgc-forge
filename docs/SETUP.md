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

# 2. Configure environment (then set SIGNUP_CODE to any invite phrase —
#    /sign-up refuses to create accounts without a matching code)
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

# 6. Create your first account (bypasses the invite code)
pnpm create:user --email you@example.com --password 'at-least-ten-chars'

# 7. Run the app
pnpm dev
```

Open <http://localhost:3000>. Only the landing page is public — the builder,
the team locker, and every `/api/vgc/*` route require a session. Sign in with
the account from step 6, or register at `/sign-up` with your `SIGNUP_CODE`.

### Managing accounts

```bash
pnpm create:user --email you@example.com --password 'at-least-ten-chars'
pnpm create:user --email you@example.com --password 'new-password' --reset
```

`create:user` is the operator escape hatch: it skips the invite code, and
`--reset` sets a new password and revokes that user's existing sessions. There
is no self-service password reset, so this is how a forgotten password gets
fixed.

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
pnpm create:user            # create an account or reset a password
```

Run `pnpm check` before committing; it is the same gate CI would run.

## Refreshing competitive data

Smogon publishes new usage statistics monthly, roughly in the first week of
the following month. Pass the month as a flag — no code edits:

```bash
pnpm sync:champions-data --month 2026-06 --dry-run   # fetch + validate only
pnpm sync:champions-data --month 2026-06             # import
```

Available flags, all optional:

| Flag                            | Default                                   |
| ------------------------------- | ----------------------------------------- |
| `--month YYYY-MM`               | `2026-07`                                 |
| `--rating <number>`             | `1760`                                    |
| `--format <id>`                 | `gen9championsvgc2026regmb`               |
| `--format-name <name>`          | Pokémon Champions VGC 2026 Regulation M-B |
| `--showdown-format-name <name>` | `[Gen 9 Champions] VGC 2026 Reg M-B`      |
| `--chaos-url <url>`             | derived from month, format, and rating    |
| `--dry-run`                     | off                                       |

`--month` and `--rating` both feed the chaos filename, so they change which
file is fetched, not just the recorded metadata. The import refuses to run if
the installed `pokemon-showdown` does not spell the format exactly as
`--showdown-format-name` — that check is what keeps legality data derived
rather than hand-maintained.

Imports are transactional and content-hashed: re-running with unchanged data
is a no-op, and a failed import never destroys the previous ready dataset.
Each month is added as a new dataset row; the app always reads the newest
`ready` one.

The `Sync competitive data` GitHub Action does this on the 5th of each month,
and can be run manually with a specific month or rating.

## Troubleshooting

- **"DATABASE_URL is required"** — `.env.local` is missing; copy it from
  `.env.example`.
- **"database \"vgc_forge\" does not exist"** — run step 3 above.
- **Generator returns 503 / "dataset not ready"** — migrations ran but no
  import has succeeded yet; run `pnpm sync:champions-data`.
- **Playwright fails to launch** — run `pnpm exec playwright install chromium`
  once.
