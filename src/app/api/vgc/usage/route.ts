import { z } from "zod";
import {
  currentDataset,
  getSpeciesUsageDetail,
  listUsageLeaders,
  whoRuns,
} from "@/lib/competitive/usage-queries";
import { requireUserApi } from "@/server/session";

/**
 * The usage explorer's read API.
 *
 * Three shapes behind one route, chosen by query parameter, because they are the
 * same resource at different zoom levels: the leaderboard, one Pokémon's full
 * breakdown, and the reverse "who runs this option" lookup.
 */

const querySchema = z.object({
  format: z.string().min(1).max(100),
  pokemon: z.string().min(1).max(80).optional(),
  search: z.string().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(400).optional(),
  offset: z.coerce.number().int().min(0).max(5000).optional(),
  optionType: z.enum(["move", "item", "ability", "nature", "tera"]).optional(),
  option: z.string().min(1).max(80).optional(),
});

export async function GET(request: Request) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    format: url.searchParams.get("format"),
    pokemon: url.searchParams.get("pokemon") ?? undefined,
    search: url.searchParams.get("search") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
    offset: url.searchParams.get("offset") ?? undefined,
    optionType: url.searchParams.get("optionType") ?? undefined,
    option: url.searchParams.get("option") ?? undefined,
  });
  if (!parsed.success)
    return Response.json({ error: "Invalid request." }, { status: 400 });

  const dataset = await currentDataset(parsed.data.format);
  if (!dataset)
    return Response.json(
      {
        error: "No verified competitive dataset is available for this format.",
      },
      { status: 404 },
    );

  if (parsed.data.optionType && parsed.data.option) {
    const users = await whoRuns(
      dataset,
      parsed.data.optionType,
      parsed.data.option,
    );
    return Response.json({ dataset, users });
  }

  if (parsed.data.pokemon) {
    const detail = await getSpeciesUsageDetail(dataset, parsed.data.pokemon);
    if (!detail)
      return Response.json(
        { error: "That Pokémon has no usage in this dataset." },
        { status: 404 },
      );
    return Response.json({ dataset, detail });
  }

  const leaders = await listUsageLeaders(dataset, {
    limit: parsed.data.limit ?? 60,
    offset: parsed.data.offset,
    search: parsed.data.search,
  });
  return Response.json({ dataset, leaders });
}
