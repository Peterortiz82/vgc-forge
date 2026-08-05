import { z } from "zod";
import { loadDatabaseSnapshot } from "@/lib/competitive/database-snapshot";
import { generateVgcTeam } from "@/lib/recommendations/vgc-generator";
import {
  isPersistable,
  listTeamVersions,
  loadRulesHash,
  saveTeamVersion,
} from "@/lib/user/teams";
import { validateWithShowdown } from "@/lib/validation/showdown";
import { requireUserApi } from "@/server/session";
import type { TeamSlot } from "@/types/domain";

/**
 * Version history for a saved team.
 *
 * A version is a new row in the same lineage rather than an update, so the older
 * version keeps its own score breakdown, validation snapshot, and the dataset it
 * was actually generated from (invariant 8). That is what lets the locker show
 * how a team changed instead of only where it ended up.
 */

const setSchema = z
  .object({ speciesId: z.string().min(1).max(80) })
  .passthrough();

const versionSchema = z.object({
  pokemon: z.string().min(1).max(80),
  format: z.string().min(1).max(100),
  mode: z
    .enum(["tournament-proven", "balanced", "favorite-focused"])
    .optional(),
  preferences: z
    .object({
      playstyle: z.enum([
        "No preference",
        "Balance",
        "Hyper offense",
        "Bulky offense",
        "Trick Room",
        "Weather",
      ]),
      speedMode: z.enum(["Automatic", "Fast", "Trick Room", "Mixed"]),
      risk: z.enum(["Consistent", "Flexible", "Aggressive"]),
    })
    .optional(),
  notes: z.string().max(4000).optional(),
  slots: z
    .array(z.object({ speciesId: z.string().min(1).max(80), set: setSchema }))
    .max(6)
    .optional(),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const { id } = await params;
  const versions = await listTeamVersions(auth.user.id, id);
  if (!versions.length)
    return Response.json({ error: "Not found." }, { status: 404 });
  return Response.json({ versions });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const { id } = await params;
  const parsed = versionSchema.safeParse(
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
      { error: "Saving a version requires verified competitive data." },
      { status: 409 },
    );

  let result;
  try {
    result = generateVgcTeam(parsed.data, snapshot);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Team generation failed.";
    return Response.json({ error: message }, { status: 422 });
  }
  if (!isPersistable(result))
    return Response.json(
      { error: "Saving a version requires verified competitive data." },
      { status: 409 },
    );

  const edited = new Map(
    (parsed.data.slots ?? []).map((slot) => [slot.speciesId, slot.set]),
  );
  if (edited.size)
    result.team = result.team.map((member) => {
      const replacement = edited.get(member.speciesId);
      return replacement
        ? { ...member, set: replacement as unknown as TeamSlot["set"] }
        : member;
    });
  result.debug.validation =
    validateWithShowdown(result.team, result.format) ?? [];

  const rulesHash = await loadRulesHash(result.format);
  if (!rulesHash)
    return Response.json(
      { error: `Format ${result.format} is not imported.` },
      { status: 409 },
    );

  const saved = await saveTeamVersion(auth.user.id, id, result, rulesHash, {
    preferences: parsed.data.preferences,
    notes: parsed.data.notes,
  });
  if (!saved) return Response.json({ error: "Not found." }, { status: 404 });
  return Response.json(saved, { status: 201 });
}
