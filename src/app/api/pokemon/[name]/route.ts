import {
  POKEAPI_BASE_URL,
  PokeApiPokemon,
  profileFromPokeApi,
} from "@/lib/pokemon/pokeapi";

export const revalidate = 86400;
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params;
  if (!/^[a-z0-9-]+$/.test(name))
    return Response.json(
      { error: "Invalid Pokémon identifier" },
      { status: 400 },
    );
  const response = await fetch(`${POKEAPI_BASE_URL}/pokemon/${name}`, {
    next: { revalidate },
  });
  if (!response.ok)
    return Response.json(
      { error: "Pokémon not found in PokeAPI" },
      { status: response.status === 404 ? 404 : 502 },
    );
  const pokemon = (await response.json()) as PokeApiPokemon;
  return Response.json(profileFromPokeApi(pokemon));
}
