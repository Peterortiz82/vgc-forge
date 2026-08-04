import { z } from "zod";
import { loadDatabaseSnapshot } from "@/lib/competitive/database-snapshot";
import { requireUserApi } from "@/server/session";

const querySchema = z.object({
  format: z.string().min(1).max(100),
  pokemon: z.string().min(1).max(80).optional(),
});

export async function GET(request: Request) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    format: url.searchParams.get("format"),
    pokemon: url.searchParams.get("pokemon") ?? undefined,
  });
  if (!parsed.success)
    return Response.json(
      { error: "Invalid format or Pokémon." },
      { status: 400 },
    );

  const snapshot = await loadDatabaseSnapshot(parsed.data.format);
  if (!snapshot)
    return Response.json(
      {
        error: "No verified competitive dataset is available for this format.",
      },
      { status: 404 },
    );

  if (parsed.data.pokemon) {
    const id = parsed.data.pokemon.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const profile = snapshot.profiles.find((entry) => entry.speciesId === id);
    const set = snapshot.sets.find(
      (entry) => entry.speciesId === id || entry.id.startsWith(`${id}-`),
    );
    if (!profile || !set)
      return Response.json(
        { error: "That Pokémon is not legal in the selected regulation." },
        { status: 404 },
      );
    return Response.json({ profile, set });
  }

  return Response.json({
    pokemon: snapshot.profiles
      .map((profile) => ({
        name: profile.speciesId,
        displayName: profile.displayName,
        dexNumber: profile.dexNumber,
        types: profile.types,
        spriteUrl: profile.spriteUrl,
      }))
      .sort(
        (a, b) =>
          a.dexNumber - b.dexNumber ||
          a.displayName.localeCompare(b.displayName),
      ),
  });
}
