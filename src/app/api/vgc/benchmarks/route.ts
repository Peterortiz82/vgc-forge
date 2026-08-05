import { z } from "zod";
import { loadDatabaseSnapshot } from "@/lib/competitive/database-snapshot";
import { threatsFromSnapshot } from "@/lib/damage/benchmarks";
import { cachedBenchmarks } from "@/lib/damage/cache";
import { CompetitiveSet } from "@/types/domain";
import { requireUserApi } from "@/server/session";

/**
 * Damage benchmarks for a set of slots.
 *
 * A POST rather than a GET because the client sends whole sets — a hand-edited
 * item or spread changes every number, so the request body is the set, not an id.
 *
 * Deliberately refuses to answer without a ready dataset. The offline fallback
 * snapshot fabricates base stats, and a survival benchmark computed from invented
 * bulk is worse than no benchmark at all.
 */

const statSpread = z.object({
  hp: z.number().int().min(0).max(252),
  atk: z.number().int().min(0).max(252),
  def: z.number().int().min(0).max(252),
  spa: z.number().int().min(0).max(252),
  spd: z.number().int().min(0).max(252),
  spe: z.number().int().min(0).max(252),
});

const requestSchema = z.object({
  format: z.string().min(1).max(100),
  threatCount: z.number().int().min(1).max(8).optional(),
  limit: z.number().int().min(1).max(8).optional(),
  slots: z
    .array(
      z.object({
        speciesId: z.string().min(1).max(80),
        set: z.object({
          ability: z.string().max(80),
          item: z.string().max(80),
          nature: z.string().max(40),
          teraType: z.string().max(20).optional(),
          evs: statSpread,
          moves: z.array(z.string().min(1).max(60)).min(1).max(4),
        }),
      }),
    )
    .min(1)
    .max(6),
});

export async function POST(request: Request) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const parsed = requestSchema.safeParse(
    await request.json().catch(() => undefined),
  );
  if (!parsed.success)
    return Response.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );

  const snapshot = await loadDatabaseSnapshot(parsed.data.format);
  if (!snapshot)
    return Response.json(
      {
        error:
          "Damage benchmarks need a verified competitive dataset; import one first.",
      },
      { status: 409 },
    );
  const datasetId = snapshot.datasets[0]?.id;
  if (!datasetId)
    return Response.json({ error: "Dataset is unavailable." }, { status: 409 });

  const threats = threatsFromSnapshot(snapshot, parsed.data.threatCount ?? 6);
  const profileById = new Map(
    snapshot.profiles.map((profile) => [profile.speciesId, profile]),
  );
  const benchmarks: Record<string, unknown> = {};
  for (const slot of parsed.data.slots) {
    const profile = profileById.get(slot.speciesId);
    if (!profile) continue;
    benchmarks[slot.speciesId] = cachedBenchmarks(
      datasetId,
      parsed.data.format,
      // The client's set is authoritative: a hand-edited spread must be what is
      // measured, not the generated set it started from.
      { profile, set: slot.set as unknown as CompetitiveSet },
      threats,
      parsed.data.limit ?? 3,
    );
  }

  return Response.json({
    benchmarks,
    threats: threats.map((threat) => ({
      speciesId: threat.speciesId,
      displayName: threat.profile.displayName,
      rank: threat.rank,
    })),
  });
}
