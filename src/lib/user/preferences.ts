import { eq } from "drizzle-orm";
import { z } from "zod";
import { database } from "@/db/client";
import { userPreferences } from "@/db/schema";
import type { Preferences } from "@/types/domain";

/**
 * user_preferences.settings is untyped jsonb, so it is validated on the way in
 * and on the way out — a row written by an older build cannot crash the
 * builder.
 */
export const preferencesSchema = z.object({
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
}) satisfies z.ZodType<Preferences>;

export const storedPreferencesSchema = z.object({
  defaultFormatId: z.string().min(1).max(100).nullable().optional(),
  settings: preferencesSchema,
});

export type StoredPreferences = z.infer<typeof storedPreferencesSchema>;

export async function getUserPreferences(
  userId: string,
): Promise<StoredPreferences | undefined> {
  const [row] = await database()
    .select({
      defaultFormatId: userPreferences.defaultFormatId,
      settings: userPreferences.settings,
    })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  if (!row) return undefined;
  const parsed = storedPreferencesSchema.safeParse(row);
  return parsed.success ? parsed.data : undefined;
}

/** One row per user (user_id is the primary key), so this upserts. */
export async function saveUserPreferences(
  userId: string,
  input: StoredPreferences,
): Promise<void> {
  const values = {
    userId,
    defaultFormatId: input.defaultFormatId ?? null,
    settings: input.settings,
    updatedAt: new Date(),
  };
  await database()
    .insert(userPreferences)
    .values(values)
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: {
        defaultFormatId: values.defaultFormatId,
        settings: values.settings,
        updatedAt: values.updatedAt,
      },
    });
}
