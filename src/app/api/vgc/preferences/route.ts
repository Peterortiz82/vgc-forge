import {
  getUserPreferences,
  saveUserPreferences,
  storedPreferencesSchema,
} from "@/lib/user/preferences";
import { requireUserApi } from "@/server/session";

export async function GET() {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const preferences = await getUserPreferences(auth.user.id);
  return Response.json({ preferences: preferences ?? null });
}

export async function PUT(request: Request) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const parsed = storedPreferencesSchema.safeParse(
    await request.json().catch(() => undefined),
  );
  if (!parsed.success)
    return Response.json(
      { error: "Invalid preferences", details: parsed.error.flatten() },
      { status: 400 },
    );
  await saveUserPreferences(auth.user.id, parsed.data);
  return Response.json({ preferences: parsed.data });
}
