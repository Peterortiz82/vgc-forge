/**
 * Deterministic display formatting.
 *
 * `toLocaleDateString()` and `Number#toLocaleString()` depend on the runtime's
 * locale and time zone, so a server component renders "04/08/2026" while the
 * browser rehydrates "8/4/2026" — React reports a hydration mismatch and throws
 * the whole subtree away. These helpers produce the same string everywhere, which
 * is what a server-rendered page needs.
 *
 * Client-only components can use the locale-aware built-ins safely, but there is
 * no reason for the app to disagree with itself about how a date looks.
 */

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** "4 Aug 2026". Read from UTC parts so the server and browser always agree. */
export function formatDate(value: Date | string | number): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "unknown date";
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** "200,850" with a thin-space-free comma grouping, independent of locale. */
export function formatCount(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value);
  const sign = rounded < 0 ? "-" : "";
  const digits = Math.abs(rounded).toString();
  let out = "";
  for (let index = 0; index < digits.length; index += 1) {
    if (index > 0 && (digits.length - index) % 3 === 0) out += ",";
    out += digits[index];
  }
  return `${sign}${out}`;
}
