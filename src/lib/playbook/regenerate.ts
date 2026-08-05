import { loadSnapshotForDataset } from "@/lib/competitive/database-snapshot";
import { analyzeTeam } from "@/lib/recommendations/analyze-team";
import type { SavedTeamSummary } from "@/lib/user/teams";
import {
  CompetitiveSet,
  Preferences,
  TeamPlaybook,
  TeamSlot,
} from "@/types/domain";
import { buildTeamPlaybook } from "./generate-playbook";

/**
 * Regenerates a saved team's "why this team" playbook on the server.
 *
 * Until now the playbook only existed inside a `useMemo` in the builder, so a
 * team in the locker could not be explained at all. Two details make this
 * reproducible rather than merely possible:
 *
 * 1. The snapshot is loaded by the team's **own** `datasetId`, not by format. The
 *    format-level loader always picks the newest ready dataset, so a team saved
 *    in July would silently be re-explained against August evidence — which
 *    invariant 8 exists to prevent.
 * 2. Preferences come from the stored row. Older teams saved before that column
 *    existed fall back to a neutral default, and say so.
 */

const NEUTRAL_PREFERENCES: Preferences = {
  playstyle: "No preference",
  speedMode: "Automatic",
  risk: "Consistent",
};

const isPreferences = (value: unknown): value is Preferences => {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.playstyle === "string" &&
    typeof record.speedMode === "string" &&
    typeof record.risk === "string"
  );
};

/** Rebuilds typed slots from the jsonb the team was stored as. */
function slotsFromStoredTeam(team: Record<string, unknown>[]): TeamSlot[] {
  return team.flatMap((member) => {
    const speciesId = member.speciesId;
    const set = member.set;
    if (typeof speciesId !== "string" || !set || typeof set !== "object")
      return [];
    return [
      {
        speciesId,
        set: set as CompetitiveSet,
        origin: member.isSelected === true ? "selected" : "generated",
        locked: false,
        recommendationReason:
          typeof member.reason === "string" ? member.reason : undefined,
      } satisfies TeamSlot,
    ];
  });
}

export type RegeneratedPlaybook = {
  playbook: TeamPlaybook;
  /** True when the stored row had no preferences and a neutral default was used. */
  preferencesAssumed: boolean;
  /** True when a newer dataset exists, so the reader knows the evidence is dated. */
  datasetMonth?: string;
};

/**
 * Returns undefined rather than throwing when the team cannot be explained —
 * a five-Pokémon team, or a dataset that has since been pruned. Callers turn that
 * into a 409 so the page still renders everything else about the team.
 */
export async function playbookForSavedTeam(
  team: SavedTeamSummary,
): Promise<RegeneratedPlaybook | undefined> {
  const slots = slotsFromStoredTeam(team.team);
  if (slots.length !== 6) return undefined;
  const snapshot = await loadSnapshotForDataset(team.datasetId);
  if (!snapshot) return undefined;
  const dataset = snapshot.datasets[0];
  const preferencesAssumed = !isPreferences(team.preferences);
  const preferences = isPreferences(team.preferences)
    ? team.preferences
    : NEUTRAL_PREFERENCES;
  const analysis = analyzeTeam(slots, preferences, snapshot.profiles);
  try {
    const playbook = buildTeamPlaybook({
      slots,
      preferences,
      catalog: snapshot.profiles,
      analysis,
      format: dataset.format,
      evidence: {
        month: dataset.month,
        ratingCutoff: dataset.ratingCutoff,
        sampleSize: dataset.sampleSize,
        label: dataset.sourceUrl,
      },
    });
    return {
      playbook,
      preferencesAssumed,
      datasetMonth: dataset.month,
    };
  } catch {
    return undefined;
  }
}

/**
 * The team analysis on its own, for surfaces that want role coverage and shared
 * weaknesses without the full playbook.
 */
export async function analysisForSavedTeam(team: SavedTeamSummary) {
  const slots = slotsFromStoredTeam(team.team);
  if (!slots.length) return undefined;
  const snapshot = await loadSnapshotForDataset(team.datasetId);
  if (!snapshot) return undefined;
  const preferences = isPreferences(team.preferences)
    ? team.preferences
    : NEUTRAL_PREFERENCES;
  return {
    analysis: analyzeTeam(slots, preferences, snapshot.profiles),
    slots,
    snapshot,
  };
}

export { slotsFromStoredTeam };
