import {
  BENCHMARK_CAVEAT,
  BenchmarkSide,
  SetBenchmarks,
  Threat,
  benchmarksForSet,
} from "./benchmarks";

/**
 * Benchmarks are deterministic for a given dataset, set, and threat list, but
 * each table costs a handful of scratch battles. The builder recomputes on every
 * regeneration and the locker on every page view, so results are memoised.
 *
 * Bounded because a single dataset has hundreds of legal species and each entry
 * holds a few dozen small objects.
 */

const CACHE_LIMIT = 400;
const cache = new Map<string, SetBenchmarks>();

/**
 * A stable key for everything that changes the numbers. Hand-edited sets must
 * produce a different key from the generated ones, so the whole set is included
 * rather than just the species.
 */
function cacheKey(
  datasetId: string,
  slot: BenchmarkSide,
  threats: Threat[],
  limit: number,
): string {
  const set = slot.set;
  const evs = Object.entries(set.evs)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([stat, value]) => `${stat}${value}`)
    .join("");
  return [
    datasetId,
    slot.profile.speciesId,
    set.nature,
    set.item,
    set.ability,
    set.teraType ?? "-",
    evs,
    [...set.moves].sort().join("/"),
    threats.map((threat) => threat.speciesId).join(","),
    limit,
  ].join("|");
}

export function cachedBenchmarks(
  datasetId: string,
  formatId: string,
  slot: BenchmarkSide,
  threats: Threat[],
  limit = 4,
): SetBenchmarks {
  const key = cacheKey(datasetId, slot, threats, limit);
  const hit = cache.get(key);
  if (hit) {
    // Re-insert so the least recently used entry is the one evicted.
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const value = benchmarksForSet(formatId, slot, threats, limit);
  cache.set(key, value);
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next();
    if (oldest.done) break;
    cache.delete(oldest.value);
  }
  return value;
}

export const emptyBenchmarks = (): SetBenchmarks => ({
  survival: [],
  offense: [],
  caveat: BENCHMARK_CAVEAT,
});
