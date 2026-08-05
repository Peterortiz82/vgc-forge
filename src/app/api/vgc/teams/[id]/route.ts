import { z } from "zod";
import {
  deleteGeneratedTeam,
  getGeneratedTeam,
  getTeamDetail,
  updateGeneratedTeam,
} from "@/lib/user/teams";
import { requireUserApi } from "@/server/session";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const { id } = await params;
  // ?detail=1 adds the stored score breakdown, validation snapshot and version
  // history; the bare shape stays as it was for existing callers.
  if (new URL(request.url).searchParams.get("detail")) {
    const detail = await getTeamDetail(auth.user.id, id);
    if (!detail) return Response.json({ error: "Not found." }, { status: 404 });
    return Response.json(detail);
  }
  const team = await getGeneratedTeam(auth.user.id, id);
  // Someone else's team is reported as missing rather than forbidden, so team
  // ids cannot be probed for existence.
  if (!team) return Response.json({ error: "Not found." }, { status: 404 });
  return Response.json({ team });
}

const patchSchema = z
  .object({
    name: z.string().trim().max(120).nullable().optional(),
    notes: z.string().max(4000).nullable().optional(),
    archived: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Nothing to update.",
  });

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const { id } = await params;
  const parsed = patchSchema.safeParse(
    await request.json().catch(() => undefined),
  );
  if (!parsed.success)
    return Response.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  const updated = await updateGeneratedTeam(auth.user.id, id, {
    // An empty name clears back to the derived label rather than storing "".
    name:
      parsed.data.name === undefined
        ? undefined
        : parsed.data.name === null || parsed.data.name === ""
          ? null
          : parsed.data.name,
    notes:
      parsed.data.notes === undefined
        ? undefined
        : parsed.data.notes === null || parsed.data.notes === ""
          ? null
          : parsed.data.notes,
    archived: parsed.data.archived,
  });
  if (!updated) return Response.json({ error: "Not found." }, { status: 404 });
  return Response.json({ ok: true });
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
