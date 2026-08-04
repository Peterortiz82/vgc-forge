/**
 * Minimal CLI argument reading shared by the sync scripts, so a monthly data
 * refresh never requires editing source.
 */

/** Reads `--name value`, or undefined when the flag is absent. */
export function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  if (value === undefined || value.startsWith("--"))
    throw new Error(`${name} requires a value.`);
  return value;
}

/** Reads a valueless flag such as `--dry-run`. */
export const flag = (name: string): boolean => process.argv.includes(name);

export function numberArgument(name: string, fallback: number): number {
  const raw = argument(name);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value))
    throw new Error(`${name} must be a number, received "${raw}".`);
  return value;
}

/**
 * Smogon publishes statistics per calendar month, so a malformed month would
 * otherwise surface as a confusing 404 from the chaos endpoint.
 */
export function monthArgument(name: string, fallback: string): string {
  const value = argument(name) ?? fallback;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value))
    throw new Error(`${name} must be formatted YYYY-MM, received "${value}".`);
  return value;
}
