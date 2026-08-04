# Roadmap

North star: a real VGC training platform — pick and practice the right team
with evidence, understand _why_ it works, and walk into a regional confident.

## Phase 1 — Foundation hardening (next)

1. **Authentication + user scoping.** The schema is already built for it
   (`users.external_auth_id`, `generated_teams.user_id`,
   `user_preferences`), so this is wiring, not redesign:
   - Recommended: **Clerk** (free tier ~10k MAU, drop-in Next.js App Router
     components, magic-link/Google sign-in a 12-year-old can use). Map
     Clerk's user id to `users.external_auth_id`.
   - No-vendor alternative: Auth.js v5 with the Drizzle adapter — free
     forever, sessions in our own Postgres, but more assembly.
   - Once signed in: persist generated teams to `generated_teams`, move
     builder preferences from localStorage to `user_preferences`, add a
     "My teams" page. Every read/write filtered by the session user id.
2. **Parameterize the sync script** (`--month`, `--rating`) so monthly data
   refreshes don't require code edits, then automate via GitHub Actions.
3. **First deploy** per DEPLOYMENT.md, so the app is usable away from the
   dev machine (e.g. at an event, from a phone).
4. **CI:** GitHub Actions running `pnpm check` + Playwright on every PR.

## Phase 2 — Training features

- **Team locker:** saved teams with notes, version history, and "why this
  team" playbook regeneration.
- **Matchup drills:** given my team vs a top-meta team, quiz the likely
  bring-four and lead pairs; score answers against teammate/lead evidence.
- **Damage-calc integration** (`@smogon/calc`): show survival benchmarks on
  each set (e.g. "survives Flutter Mane Moonblast at 252 SpA").
- **Speed-tier explorer:** sorted speed table for the current meta with
  Tailwind/Icy Wind/Trick Room toggles — the #1 thing to memorize per meta.
- **Usage explorer:** browsable per-Pokémon usage, items, spreads, teammates
  straight from `option_usage` / `teammate_stats` (data is already in the DB;
  it just needs UI).

## Phase 3 — Real tournament evidence

- Tournament/team-list adapter populating `observed_sets` with fully
  correlated real sets (open team sheets from majors), upgrading set
  confidence from "assembled" to "observed".
- Personal results log: record ladder/tournament games, surface win rates by
  matchup and lead pair, feed that back into practice drills.
- Regulation change readiness: when a new regulation drops, the format id,
  rules hash, and validator all change together — the import pipeline
  already models this; add a second format row and a format switcher UI.

## Phase 4 — Stretch

- Battle-sim practice vs simple AI (pokemon-showdown's engine is already a
  dependency).
- Team-sheet OCR/import from the official app format.
- Historical games (SwSh, SM) — each needs its own rules + evidence adapter,
  per the "exact format only" invariant.
