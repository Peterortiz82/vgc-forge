import { writeFile } from "node:fs/promises";
import { mkdir } from "node:fs/promises";
import { z } from "zod";
import { evidence, profiles, sets } from "../src/data/seed";

// The network adapter is deliberately isolated. The MVP ships with the checked-in fallback;
// a future adapter can use @pkmn/smogon without making the web app depend on runtime scraping.
const snapshotSchema = z.object({
  snapshotDate: z.string(),
  sourceLabel: z.string(),
  profileCount: z.number().positive(),
  setCount: z.number().positive(),
});
async function main() {
  const snapshot = snapshotSchema.parse({
    snapshotDate: evidence.snapshotDate,
    sourceLabel: evidence.sourceLabel,
    profileCount: profiles.length,
    setCount: sets.length,
  });
  await mkdir("src/data/snapshots", { recursive: true });
  await writeFile(
    "src/data/snapshots/current.json",
    `${JSON.stringify(snapshot, null, 2)}\n`,
  );
  console.log(
    `VGC Forge snapshot validated: ${snapshot.profileCount} profiles, ${snapshot.setCount} sets (${snapshot.snapshotDate}).`,
  );
  console.log(
    "Source: checked-in fallback sample data. Upstream synchronization adapter is isolated and intentionally offline-safe for the MVP.",
  );
}
main().catch((error) => {
  console.error(
    "VGC data sync failed:",
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
});
