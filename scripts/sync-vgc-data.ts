import { writeFile, mkdir } from "node:fs/promises";
import { z } from "zod";
import { evidence, profiles, sets } from "../src/data/seed";
const schema = z.object({
  snapshotDate: z.string(),
  sourceLabel: z.string(),
  profileCount: z.number().positive(),
  setCount: z.number().positive(),
});
async function main() {
  const snapshot = schema.parse({
    snapshotDate: evidence.snapshotDate,
    sourceLabel: evidence.sourceLabel,
    profileCount: profiles.length,
    setCount: sets.length,
  });
  await mkdir("src/data/snapshots", { recursive: true });
  await writeFile(
    "src/data/snapshots/current.json",
    JSON.stringify(snapshot, null, 2) + "\n",
  );
  console.log(
    `VGC Forge snapshot validated: ${snapshot.profileCount} profiles, ${snapshot.setCount} sets (${snapshot.snapshotDate}).`,
  );
}
main().catch((e) => {
  console.error("VGC data sync failed:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
