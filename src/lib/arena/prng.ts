/**
 * A tiny deterministic PRNG for the arena's AI.
 *
 * The arena replays every battle from stored inputs, so the AI must be a pure
 * function of that state — if it consulted `Math.random()` a replay would diverge
 * and the whole design would fall apart. Seeded from the battle seed plus how many
 * choices have been made, so each decision point has its own stream and the same
 * decision point always produces the same stream.
 *
 * Deliberately not `pokemon-showdown`'s PRNG: the policy layer stays
 * framework-agnostic and testable without the simulator.
 */

/** FNV-1a. Small, stable across runs, and good enough to spread a seed string. */
function hash(value: string): number {
  let h = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    h ^= value.charCodeAt(index);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export type Prng = {
  /** Uniform in [0, 1). */
  next(): number;
  /** Uniform integer in [0, bound). */
  int(bound: number): number;
  /** Picks an element, or undefined for an empty list. */
  pick<T>(items: readonly T[]): T | undefined;
};

/** mulberry32: 32-bit state, excellent distribution for its size. */
export function createPrng(...parts: (string | number)[]): Prng {
  let state = hash(parts.join(":"));
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (bound) => (bound <= 0 ? 0 : Math.floor(next() * bound)),
    pick: (items) =>
      items.length ? items[Math.floor(next() * items.length)] : undefined,
  };
}
