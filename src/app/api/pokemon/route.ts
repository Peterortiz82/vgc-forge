import { POKEAPI_BASE_URL, PokeApiListEntry } from "@/lib/pokemon/pokeapi";
import { requireUserApi } from "@/server/session";

export const revalidate = 86400;
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const response = await fetch(`${POKEAPI_BASE_URL}/pokemon?limit=2000`, {
    next: { revalidate },
  });
  if (!response.ok)
    return Response.json(
      { error: "PokeAPI catalog unavailable" },
      { status: 502 },
    );
  const payload = (await response.json()) as {
    count: number;
    results: { name: string; url: string }[];
  };
  const results: PokeApiListEntry[] = payload.results.map((entry) => ({
    ...entry,
    dexNumber: Number(entry.url.split("/").filter(Boolean).pop()),
  }));
  return Response.json({ source: "PokéAPI v2", count: payload.count, results });
}
