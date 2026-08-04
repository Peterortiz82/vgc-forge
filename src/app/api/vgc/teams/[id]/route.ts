import { deleteGeneratedTeam, getGeneratedTeam } from "@/lib/user/teams";
import { requireUserApi } from "@/server/session";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const { id } = await params;
  const team = await getGeneratedTeam(auth.user.id, id);
  // Someone else's team is reported as missing rather than forbidden, so team
  // ids cannot be probed for existence.
  if (!team) return Response.json({ error: "Not found." }, { status: 404 });
  return Response.json({ team });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const { id } = await params;
  const deleted = await deleteGeneratedTeam(auth.user.id, id);
  if (!deleted) return Response.json({ error: "Not found." }, { status: 404 });
  return new Response(null, { status: 204 });
}
