import { loadCompetitiveSnapshot } from "@/lib/competitive/store";
import { listDatabaseFormats } from "@/lib/competitive/database-snapshot";

/** Developer-facing status endpoint; keep it behind platform auth in production. */
export async function GET() {
  const databaseFormats = await listDatabaseFormats();
  if (databaseFormats.length)
    return Response.json({
      datasets: databaseFormats,
      pokemonWithCompetitiveData:
        databaseFormats[0]?.pokemonWithCompetitiveData ?? 0,
      lastSuccessfulImport: databaseFormats[0]?.importedAt,
    });
  const snapshot = await loadCompetitiveSnapshot();
  return Response.json({
    datasets: snapshot.datasets.map((dataset) => ({
      id: dataset.id,
      format: dataset.format,
      month: dataset.month,
      ratingCutoff: dataset.ratingCutoff,
      sampleSize: dataset.sampleSize,
      status: dataset.status,
      importedAt: dataset.importedAt,
      failureReason: dataset.failureReason,
    })),
    pokemonWithCompetitiveData: snapshot.species.length,
    lastSuccessfulImport: snapshot.datasets
      .filter((dataset) => dataset.status === "ready")
      .sort((a, b) => b.importedAt.localeCompare(a.importedAt))[0]?.importedAt,
  });
}
