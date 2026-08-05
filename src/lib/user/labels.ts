/**
 * Display helpers for saved teams.
 *
 * Deliberately in their own module rather than beside the queries in `teams.ts`:
 * that file imports the postgres client, so a client component pulling one label
 * helper out of it would drag the database driver into the browser bundle.
 */

/** A team's display name, falling back to its anchor when the user has not named it. */
export function teamLabel(team: {
  name?: string | null;
  anchorPokemonId: string;
}): string {
  if (team.name?.trim()) return team.name.trim();
  const anchor = team.anchorPokemonId
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
  return `${anchor} core`;
}
