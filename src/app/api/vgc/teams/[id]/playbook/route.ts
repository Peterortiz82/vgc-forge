import { playbookForSavedTeam } from "@/lib/playbook/regenerate";
import { getGeneratedTeam } from "@/lib/user/teams";
import { requireUserApi } from "@/server/session";

/**
 * Regenerates a saved team's playbook from the dataset it was built against.
 *
 * A GET because the answer is a pure function of stored state — same team, same
 * dataset, same playbook, which is what makes it worth showing at all.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const { id } = await params;
  const team = await getGeneratedTeam(auth.user.id, id);
  if (!team) return Response.json({ error: "Not found." }, { status: 404 });
  const regenerated = await playbookForSavedTeam(team);
  if (!regenerated)
    return Response.json(
      {
        error:
          "This team cannot be re-explained: it needs six Pokémon and the dataset it was generated from.",
      },
      { status: 409 },
    );
  return Response.json(regenerated);
}
