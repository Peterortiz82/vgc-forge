# VGC Forge — assistant guidance

@AGENTS.md

## Docs

- `docs/SETUP.md` — verified local setup (Node via mise/nvm, Postgres role, import)
- `docs/ARCHITECTURE.md` — data flow, module map, and the eleven key invariants
- `docs/DEPLOYMENT.md` — free-tier deploy plan (Vercel + Neon) and known risks
- `docs/ROADMAP.md` — phased plan; the first deploy is next

## Environment gotchas (this machine)

- The default shell Node is 20 (nvm); the project needs 22–25. Use
  `mise x node@22 -- pnpm <cmd>` or `mise use node@22`.
- Local Postgres 18 runs on the default socket; the app DB is `vgc_forge`
  (role `vgc_forge`, password `vgc_forge`, per `.env.local`).

## Working rules

- Run `pnpm check` before handoff (format, lint, typecheck, tests, build).
- Never hand-maintain legality data — it derives from the installed
  `pokemon-showdown` format validator (see ARCHITECTURE.md invariants).
- The same goes for game _mechanics_. Champions changes the stat formula and
  two dozen move base powers, so damage comes from the simulator via
  `src/lib/damage/oracle.ts` and never from a mainline calculator.
- Keep recommendation/validation/export logic in `src/lib/**`,
  framework-agnostic; components only render and dispatch. `pokemon-showdown` is
  server-only (`serverExternalPackages`); anything the browser needs uses
  `@pkmn/dex` instead.
- Database changes go through Drizzle: edit `src/db/schema.ts`, then
  `pnpm db:generate` + `pnpm db:migrate`. Never edit `drizzle/*.sql` by hand.
- In server components, format dates and numbers with `src/lib/format.ts`.
  `toLocaleDateString()` differs between the server and the browser and causes a
  hydration failure.
- New pages and routes are closed by default, and belong in the signed-out
  guardrail loops in `tests/e2e/my-teams.spec.ts`.
