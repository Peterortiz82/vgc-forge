import { z } from "zod";
import { PRNG } from "pokemon-showdown";
import { loadDatabaseSnapshot } from "@/lib/competitive/database-snapshot";
import { metaOpponent, savedTeamOpponent } from "@/lib/arena/opponents";
import { pickedTeamSize } from "@/lib/arena/engine";
import { AI_LEVELS } from "@/lib/arena/types";
import type { BattleMember } from "@/lib/arena/types";
import { createBattle, listBattles } from "@/lib/user/battles";
import { slotsFromStoredTeam } from "@/lib/playbook/regenerate";
import { getGeneratedTeam, teamLabel } from "@/lib/user/teams";
import { requireUserApi } from "@/server/session";
import type { CompetitiveSet } from "@/types/domain";

/**
 * Creating a practice battle.
 *
 * Everything the battle will ever need is resolved here and stored: the seed, both
 * teams in full, and the AI level. Nothing is regenerated later — teams built by a
 * generator are only reproducible if the generator, dataset and inputs all match,
 * and a battle must survive a data import that changes any of them.
 */

const createSchema = z.object({
  format: z.string().min(1).max(100),
  aiLevel: z.enum(["random", "coach", "tournament"]),
  /** A saved team id, or omit to use the sets posted in `team`. */
  teamId: z.string().uuid().optional(),
  team: z
    .array(
      z.object({
        speciesId: z.string().min(1).max(80),
        displayName: z.string().min(1).max(80),
        set: z.record(z.unknown()),
      }),
    )
    .min(4)
    .max(6)
    .optional(),
  opponent: z
    .object({
      source: z.enum(["meta-rank", "saved-team"]),
      rank: z.number().int().min(1).max(10).optional(),
      teamId: z.string().uuid().optional(),
    })
    .default({ source: "meta-rank", rank: 1 }),
  /** Optional fixed seed, so a battle can be reproduced deliberately. */
  seed: z.string().max(80).optional(),
});

export async function GET() {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const battles = await listBattles(auth.user.id);
  return Response.json({ battles, levels: AI_LEVELS });
}

export async function POST(request: Request) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const parsed = createSchema.safeParse(
    await request.json().catch(() => undefined),
  );
  if (!parsed.success)
    return Response.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );

  const snapshot = await loadDatabaseSnapshot(parsed.data.format);
  if (!snapshot)
    return Response.json(
      {
        error:
          "The arena needs a verified competitive dataset — every damage number comes from it. Run the data import first.",
      },
      { status: 409 },
    );
  const datasetId = snapshot.datasets[0]?.id;
  if (!datasetId)
    return Response.json({ error: "Dataset unavailable." }, { status: 409 });

  const minimum = pickedTeamSize(parsed.data.format);

  // The player's side: a saved team, or the sets posted from the builder.
  let playerTeam: BattleMember[] = [];
  let teamId: string | undefined;
  if (parsed.data.teamId) {
    const saved = await getGeneratedTeam(auth.user.id, parsed.data.teamId);
    if (!saved)
      return Response.json({ error: "Team not found." }, { status: 404 });
    teamId = saved.id;
    const profileById = new Map(
      snapshot.profiles.map((profile) => [profile.speciesId, profile]),
    );
    playerTeam = slotsFromStoredTeam(saved.team).flatMap((slot) => {
      const profile = profileById.get(slot.speciesId);
      if (!profile) return [];
      return [
        {
          speciesId: slot.speciesId,
          displayName: profile.displayName,
          set: slot.set,
        },
      ];
    });
  } else if (parsed.data.team) {
    playerTeam = parsed.data.team.map((member) => ({
      speciesId: member.speciesId,
      displayName: member.displayName,
      set: member.set as unknown as CompetitiveSet,
    }));
  }
  if (playerTeam.length < minimum)
    return Response.json(
      {
        error: `A practice battle needs at least ${minimum} Pokémon with readable sets.`,
      },
      { status: 422 },
    );

  // The opponent.
  let opponent;
  if (parsed.data.opponent.source === "saved-team") {
    const id = parsed.data.opponent.teamId;
    if (!id)
      return Response.json(
        { error: "Choose which saved team to play against." },
        { status: 400 },
      );
    const saved = await getGeneratedTeam(auth.user.id, id);
    if (!saved)
      return Response.json(
        { error: "Opponent team not found." },
        { status: 404 },
      );
    const profileById = new Map(
      snapshot.profiles.map((profile) => [profile.speciesId, profile]),
    );
    opponent = savedTeamOpponent(
      teamLabel(saved),
      slotsFromStoredTeam(saved.team).flatMap((slot) => {
        const profile = profileById.get(slot.speciesId);
        if (!profile) return [];
        return [
          {
            speciesId: slot.speciesId,
            displayName: profile.displayName,
            set: slot.set,
          },
        ];
      }),
    );
  } else {
    opponent = metaOpponent(snapshot, parsed.data.opponent.rank ?? 1);
  }
  if (!opponent)
    return Response.json(
      { error: "Could not build an opponent from this dataset." },
      { status: 422 },
    );

  // A fresh seed per battle unless one was supplied. Stored verbatim, because the
  // entire battle is a function of it.
  const seed = parsed.data.seed || (PRNG.generateSeed() as unknown as string);
  const id = await createBattle(auth.user.id, {
    formatId: parsed.data.format,
    datasetId,
    teamId,
    seed,
    playerTeam,
    opponentTeam: opponent.members,
    opponentLabel: opponent.label,
    opponentSource: opponent.source,
    aiLevel: parsed.data.aiLevel,
  });
  console.info(
    JSON.stringify({
      event: "arena_battle_created",
      battleId: id,
      aiLevel: parsed.data.aiLevel,
      opponentSource: opponent.source,
    }),
  );
  return Response.json(
    { id, provenance: opponent.provenance },
    { status: 201 },
  );
}
