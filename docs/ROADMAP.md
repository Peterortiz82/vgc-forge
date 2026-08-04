# Roadmap

North star: a real VGC training platform — pick and practice the right team
with evidence, understand _why_ it works, and walk into a regional confident.

## Phase 1 — Foundation hardening (in progress)

1. **Authentication + user scoping.** ✅ Done. Built as first-party email +
   password with server-side sessions rather than Clerk or Auth.js: for a
   two-person app, `node:crypto` scrypt plus a `sessions` table needs no
   vendor, no new dependency, and no signing secret. Sign-up is gated by
   `SIGNUP_CODE`, and `pnpm create:user` seeds or resets an account directly.
   The app is private: only the landing page is public, and team generation
   now requires a session too. Users save teams to `generated_teams` (with
   `recommendation_scores` and a `validation_results` snapshot), keep
   preferences in `user_preferences`, and browse `/my-teams`. Every read and
   write is scoped by session user id. `users.external_auth_id` is now unused
   and reserved for a future OAuth provider.
2. **Parameterize the sync script.** ✅ Done. `pnpm sync:champions-data`
   accepts `--month`, `--rating`, `--format`, `--format-name`,
   `--showdown-format-name`, `--chaos-url`, and `--dry-run`; the
   `Sync competitive data` workflow runs it on the 5th of each month.
3. **First deploy** per DEPLOYMENT.md, so the app is usable away from the
   dev machine (e.g. at an event, from a phone). ← next
4. **CI:** ✅ Done. `ci.yml` runs `pnpm check` on every PR plus a Playwright
   job against a real Postgres service and a live import.

Deferred from Phase 1: password reset (no email infrastructure; with two
accounts a manual DB update is fine) and pruning superseded datasets before
Neon's free storage cap.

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
