import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { CompetitiveSnapshot } from "./models";
import { fallbackSnapshot } from "./snapshot";

const snapshotPath = path.join(
  process.cwd(),
  "src/data/snapshots/current.json",
);
let cached: { mtimeMs: number; value: CompetitiveSnapshot } | undefined;

/** Cached file read; imports invalidate it by replacing the snapshot file. */
export async function loadCompetitiveSnapshot(): Promise<CompetitiveSnapshot> {
  try {
    const info = await stat(snapshotPath);
    if (cached?.mtimeMs === info.mtimeMs) return cached.value;
    const parsed = JSON.parse(
      await readFile(snapshotPath, "utf8"),
    ) as Partial<CompetitiveSnapshot>;
    if (
      parsed.schemaVersion !== 1 ||
      !parsed.datasets ||
      !parsed.profiles ||
      !parsed.sets ||
      !parsed.species ||
      !parsed.teammates ||
      !parsed.metaThreats
    )
      return fallbackSnapshot;
    cached = { mtimeMs: info.mtimeMs, value: parsed as CompetitiveSnapshot };
    return cached.value;
  } catch {
    return fallbackSnapshot;
  }
}
