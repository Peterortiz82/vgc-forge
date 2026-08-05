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
2. ~~Slim the dependency by pruning `pokemon-showdown/dist/data`.~~ **No longer
   available.** Phase 2 uses the package for far more than the validator: the
   damage oracle reads the Champions mod's own move and item data, and the arena
   resolves the format through `dist/data/mods/**`. Pruning would break both.
   Render is now the only fallback.

### What the arena costs at runtime

The arena adds **CPU, not bytes** — `pokemon-showdown` was already in the bundle.
Every request replays a battle from stored choices (~40 `choose()` calls, single
digit milliseconds) and computing damage previews for the move buttons is another
few tens of milliseconds, so a turn is comfortably inside a Hobby-tier function
timeout. Battles are capped at 40 turns so a replay cannot grow without bound.
Building a _new_ battle is the slow path, because it runs the generator and the
team validator to assemble the opponent; budget a few seconds for that one call.

## Deploy steps (Vercel + Neon)

1. Create a Neon project; copy its connection string.
2. Run migrations and the first import from your laptop against Neon:
   ```bash
   DATABASE_URL='<neon-url>' pnpm db:migrate
   DATABASE_URL='<neon-url>' pnpm sync:champions-data
   ```
3. Import the GitHub repo into Vercel and set both environment variables:
   - `DATABASE_URL` — the Neon connection string.
   - `SIGNUP_CODE` — the invite phrase required to create an account. Without
     it, `/sign-up` refuses every attempt, which is the intended state if you
     do not want new accounts.

   There is no third secret: sessions are random tokens stored (hashed) in
   Postgres, so nothing needs signing.

4. Add `DATABASE_URL` as a **repository secret** as well, so the
   `Sync competitive data` workflow can reach Neon.
5. Create your account against Neon from your laptop:
   ```bash
   DATABASE_URL='<neon-url>' pnpm create:user --email you@example.com --password '<password>'
   ```
6. Smoke-test: `/` loads while signed out, `/builder` redirects to `/sign-in`,
   `/api/vgc/data-status` returns 401 signed out, then sign in and confirm a
   generation and a save.

## Monthly data refresh

Smogon publishes stats for month N in early month N+1.

- **Automated (default):** the `Sync competitive data` workflow runs on the
  5th of each month, importing the previous month using `DATABASE_URL` from
  repository secrets. It writes only to Postgres, so there is nothing to
  commit back, and reruns short-circuit on the content hash. It can also be
  triggered manually with an explicit `month`, `rating`, or `dry-run`.
- **Manual:** run it yourself against Neon. See `SETUP.md` for the full flag
  list.

  ```bash
  DATABASE_URL='<neon-url>' pnpm sync:champions-data --month 2026-08
  ```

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
