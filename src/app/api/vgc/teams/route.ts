import { z } from "zod";
import { loadDatabaseSnapshot } from "@/lib/competitive/database-snapshot";
import { generateVgcTeam } from "@/lib/recommendations/vgc-generator";
import {
  isPersistable,
  listGeneratedTeams,
  loadRulesHash,
  saveGeneratedTeam,
} from "@/lib/user/teams";
import { validateWithShowdown } from "@/lib/validation/showdown";
import { requireUserApi } from "@/server/session";
import type { TeamSlot } from "@/types/domain";

const setSchema = z
  .object({ speciesId: z.string().min(1).max(80) })
  .passthrough();

const saveSchema = z.object({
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
  name: z.string().trim().min(1).max(120).optional(),
  notes: z.string().max(4000).optional(),
  /**
   * The team as it currently stands in the builder. Used only to carry across
   * hand-edited sets; scores, dataset provenance and legality are always
   * re-derived on the server.
   */
  slots: z
    .array(z.object({ speciesId: z.string().min(1).max(80), set: setSchema }))
    .max(6)
    .optional(),
});

export async function GET() {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const teams = await listGeneratedTeams(auth.user.id);
  return Response.json({ teams });
}

export async function POST(request: Request) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const parsed = saveSchema.safeParse(
    await request.json().catch(() => undefined),
  );
  if (!parsed.success)
    return Response.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );

  // Saving deliberately does not fall back to the offline snapshot: a saved
  // team must point at a real competitive_datasets row to stay reproducible.
  const snapshot = await loadDatabaseSnapshot(parsed.data.format);
  if (!snapshot)
    return Response.json(
      {
        error:
          "Saving requires verified competitive data. Run the data import first.",
      },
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
      { error: "Saving requires verified competitive data." },
      { status: 409 },
    );

  // Preserve hand-edited sets, then re-validate the team that is actually
  // being stored so validation_results reflects the saved sets.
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
  const problems = validateWithShowdown(result.team, result.format);
  result.debug.validation = problems ?? [];

  const rulesHash = await loadRulesHash(result.format);
  if (!rulesHash)
    return Response.json(
      { error: `Format ${result.format} is not imported.` },
      { status: 409 },
    );

  const id = await saveGeneratedTeam(auth.user.id, result, rulesHash, {
    // Stored so the team's playbook can be regenerated later under the settings
    // it was actually built with rather than whatever is current.
    preferences: parsed.data.preferences,
    name: parsed.data.name,
    notes: parsed.data.notes,
  });
  return Response.json({ id }, { status: 201 });
}
