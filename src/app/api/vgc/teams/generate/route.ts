import { z } from "zod";
import { loadCompetitiveSnapshot } from "@/lib/competitive/store";
import { loadDatabaseSnapshot } from "@/lib/competitive/database-snapshot";
import { generateVgcTeam } from "@/lib/recommendations/vgc-generator";
import { requireUserApi } from "@/server/session";

const requestSchema = z.object({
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
});

export async function POST(request: Request) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const startedAt = Date.now();
  const parsed = requestSchema.safeParse(
    await request.json().catch(() => undefined),
  );
  if (!parsed.success)
    return Response.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  const snapshot =
    (await loadDatabaseSnapshot(parsed.data.format)) ??
    (await loadCompetitiveSnapshot());
  try {
    const result = generateVgcTeam(parsed.data, snapshot);
    console.info(
      JSON.stringify({
        event: "vgc_recommendation",
        format: parsed.data.format,
        mode: parsed.data.mode ?? "balanced",
        preferences: parsed.data.preferences,
        selectedPokemon: parsed.data.pokemon.toLowerCase(),
        durationMs: Date.now() - startedAt,
        confidence: result.confidence.score,
      }),
    );
    return Response.json(result);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Team generation failed.";
    console.warn(
      JSON.stringify({
        event: "vgc_recommendation_failed",
        format: parsed.data.format,
        reason: message,
      }),
    );
    const status =
      message.includes("not legal") ||
      message.includes("no competitive profile")
        ? 422
        : 503;
    return Response.json({ error: message }, { status });
  }
}
