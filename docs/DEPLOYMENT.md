# Deployment (free-tier plan)

Goal: host VGC Forge for ~$0/month. The app is a standard Next.js server plus
PostgreSQL, so the cheapest realistic stack is a free Next.js host plus a
free managed Postgres.

## Recommended stack

| Piece     | Service                 | Free tier fit                                                          |
| --------- | ----------------------- | ---------------------------------------------------------------------- |
| App       | **Vercel** (Hobby plan) | Native Next.js host; Hobby is free for non-commercial use              |
| Database  | **Neon** (free plan)    | Serverless Postgres, ~0.5 GB storage; our dataset is ~43 MB, so plenty |
| Data sync | GitHub Actions (free)   | Monthly workflow runs `pnpm sync:champions-data` against the Neon URL  |

Why Neon over Supabase free: Supabase pauses projects after ~1 week of
inactivity and needs a manual resume; Neon autosuspends but wakes on the next
query automatically, which suits an app used in bursts.

## Known risk to verify at first deploy

`pokemon-showdown` is ~144 MB unpacked and is declared a
`serverExternalPackages` entry, so it ships inside the serverless function
bundle. Vercel's per-function limit is 250 MB uncompressed. It should fit,
but this is the one thing most likely to fail the first deploy.

If it doesn't fit, fallback options in order of preference:

1. **Render free web service** — runs the app as a plain Node server
   (`pnpm build && pnpm start`), no bundle-size ceiling. Trade-off: free
   instances sleep after idle and cold-start in ~30–60 s.
2. Slim the dependency — the validator only needs Gen 9 data; a patch/prune
   step could delete unused generations from `pokemon-showdown/dist/data`.

## Deploy steps (Vercel + Neon)

1. Create a Neon project; copy its connection string.
2. Run migrations and the first import from your laptop against Neon:
   ```bash
   DATABASE_URL='<neon-url>' pnpm db:migrate
   DATABASE_URL='<neon-url>' pnpm sync:champions-data
   ```
3. Import the GitHub repo into Vercel; set env var `DATABASE_URL` to the
   Neon URL; deploy.
4. Smoke-test `/api/vgc/data-status` (should show the ready dataset) and a
   generation from the builder.

## Monthly data refresh

Smogon publishes stats for month N in early month N+1. Options:

- **Manual (simplest):** bump `MONTH` in `scripts/sync-champions-data.ts`,
  run `DATABASE_URL='<neon-url>' pnpm sync:champions-data` locally, commit.
- **Automated:** a GitHub Actions scheduled workflow that checks out the
  repo, runs the sync with `DATABASE_URL` from repo secrets. (Worth doing
  once the month constant is made a CLI argument instead of a hardcoded
  constant.)

## Costs to watch even on free tiers

- **Vercel image optimization:** the app currently uses plain `<img>` for
  Pokémon sprites served from Showdown's CDN. Counterintuitively this is the
  _cheap_ choice — `next/image` optimization has a metered free quota. Keep
  `<img>` (or `next/image` with `unoptimized`) for external sprites.
- **Neon storage:** one dataset ≈ 43 MB. Old datasets accumulate per import
  (by design, `superseded` status exists). Prune old datasets occasionally
  or add a cleanup step to the sync script before storage approaches the
  free cap (~10 months of history).
- **Vercel Hobby is non-commercial.** Fine for a personal training tool;
  revisit if the app ever takes payments or ads.
