import { evidence, profiles, sets } from "@/data/seed";
import { fallbackFormat } from "@/data/formats";
import { CompetitiveSnapshot } from "./models";

const normalized = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Offline data is intentionally marked fallback and never presented as usage. */
export const fallbackSnapshot: CompetitiveSnapshot = {
  schemaVersion: 1,
  datasets: [
    {
      id: "fallback-sandbox-2026-08",
      format: fallbackFormat,
      month: evidence.snapshotDate.slice(0, 7),
      ratingCutoff: 0,
      sampleSize: 0,
      source: "fallback",
      importedAt: evidence.snapshotDate,
      status: "fallback",
    },
  ],
  profiles,
  sets,
  species: profiles.map((profile) => ({
    speciesId: profile.speciesId,
    usage: {
      speciesId: profile.speciesId,
      usage: evidence.speciesUsage[profile.speciesId] ?? 0,
      rawCount: 0,
    },
    abilities: [],
    items: [],
    moves: [],
    teraTypes: [],
    natures: [],
    spreads: [],
    checksAndCounters: [],
    roles: profile.roles,
  })),
  teammates: profiles.flatMap((profile) =>
    Object.entries(evidence.teammateWeights[profile.speciesId] ?? {}).map(
      ([teammateId, conditionalUsage]) => ({
        speciesId: profile.speciesId,
        teammateId,
        count: 0,
        conditionalUsage,
        lift:
          conditionalUsage /
          Math.max(0.05, evidence.speciesUsage[teammateId] ?? 0.05),
        sampleSize: 0,
      }),
    ),
  ),
  metaThreats: profiles
    .map((profile) => ({
      speciesId: profile.speciesId,
      usage: evidence.speciesUsage[profile.speciesId] ?? 0,
      rawCount: 0,
    }))
    .sort((a, b) => b.usage - a.usage),
};

export const toSpeciesId = normalized;

export function selectDataset(
  snapshot: CompetitiveSnapshot,
  formatId: string,
): CompetitiveSnapshot["datasets"][number] | undefined {
  return snapshot.datasets
    .filter(
      (dataset) =>
        dataset.format.id === formatId && dataset.status !== "failed",
    )
    .sort(
      (a, b) =>
        b.month.localeCompare(a.month) ||
        b.ratingCutoff - a.ratingCutoff ||
        b.sampleSize - a.sampleSize,
    )[0];
}

/** Prefer strong ladders only after they clear a useful sample-size floor. */
export function selectPreferredDataset(
  snapshot: CompetitiveSnapshot,
  formatId: string,
  minimumHighRatingSample = 500,
) {
  const candidates = snapshot.datasets
    .filter(
      (dataset) => dataset.format.id === formatId && dataset.status === "ready",
    )
    .sort(
      (a, b) =>
        b.month.localeCompare(a.month) || b.ratingCutoff - a.ratingCutoff,
    );
  const highRated = candidates.find(
    (dataset) =>
      dataset.ratingCutoff > 0 && dataset.sampleSize >= minimumHighRatingSample,
  );
  return highRated ?? candidates[0] ?? selectDataset(snapshot, formatId);
}
