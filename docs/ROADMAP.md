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
   dev machine (e.g. at an event, from a phone). ← next. Note that the arena
   rules out the "prune `pokemon-showdown/dist/data`" size mitigation listed
   there: it needs the mods and random-battle data intact.
4. **CI:** ✅ Done. `ci.yml` runs `pnpm check` on every PR plus a Playwright
   job against a real Postgres service and a live import.

Deferred from Phase 1: password reset (no email infrastructure; with two
accounts a manual DB update is fine) and pruning superseded datasets before
Neon's free storage cap.

## Phase 2 — Training features ✅ Done

- **Team locker:** ✅ `/my-teams/[id]` renders the score breakdown and
  validation snapshot that had been written on every save since Phase 1 and read
  by nothing. Notes and names via `PATCH`, version history as a self-referencing
  lineage (`parent_team_id`, `version`) so an older revision keeps its own
  evidence, and server-side playbook regeneration from the team's _own_
  `datasetId` rather than the newest one.
- **Matchup drills:** ✅ Built as the team-preview step of a battle rather than a
  separate quiz — you pick four and order your leads, get graded, then play the
  game you committed to. Scored from the real sets on both sides (full 6×6
  simulator damage matrix), speed control, support roles, and Smogon's
  checks-and-counters. Every line is labelled `derived` or `observed`; nothing
  claims a bring-four rate, because chaos data is team-level.
- **Damage benchmarks:** ✅ Done, but **not** with `@smogon/calc`. That library
  cannot be correct for this format: Pokémon Champions replaces the stat formula
  (`base + EV + 20`, no IVs, no level term) and changes the base power or
  accuracy of two dozen moves, so a mainline calculator prints confidently wrong
  numbers. `src/lib/damage/oracle.ts` instead reads all sixteen damage rolls out
  of the installed simulator, which is the same source of truth invariant 1
  already uses for legality.
- **Speed-tier explorer:** ✅ `/speed-tiers`, every legal species at its
  most-used spread with Tailwind / Trick Room / Icy Wind / Scarf / Booster /
  paralysis toggles, your own team pinned into the table, and an
  outspeed percentile per member.
- **Usage explorer:** ✅ `/meta`, with targeted queries rather than the snapshot
  loader (which filters at a usage floor and would truncate the long tail). Adds
  the reverse lookups two new indexes enable, and finally displays
  checks-and-counters.
- **Practice arena** (pulled forward from Phase 4): ✅ Real Regulation M-B
  doubles against an AI at three levels — Random, Coach, and a Tournament
  opponent that searches a turn ahead and models your habits. A battle is stored
  as its inputs and replayed on every request, so it resumes after a reload and
  any turn can be reviewed or saved as a scenario puzzle. Puzzles are graded by
  regret against the strongest line.

`drill_attempts` now records every graded answer with its prompt, which is the
substrate Phase 3's personal results log needs.

Deferred from Phase 2: an "observed lead frequency" signal, which needs the
Phase 3 tournament adapter — chaos data cannot support it.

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

- ~~Battle-sim practice vs simple AI~~ — done early in Phase 2; the engine was
  already a dependency and the arena is what makes the rest of the app worth
  practising with. What is left here is depth: a search deeper than one turn,
  and switch prediction.
- Team-sheet OCR/import from the official app format.
- Historical games (SwSh, SM) — each needs its own rules + evidence adapter,
  per the "exact format only" invariant.
