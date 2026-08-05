"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { NotebookPen, Swords, Trash2, Upload } from "lucide-react";
import { useTeamStore } from "@/store/team-store";
import { teamLabel } from "@/lib/user/labels";
import type { SavedTeamSummary } from "@/lib/user/teams";
import type { CompetitiveSet, TeamSlot } from "@/types/domain";
import { formatDate } from "@/lib/format";

type StoredMember = {
  speciesId?: string;
  set?: CompetitiveSet;
  origin?: TeamSlot["origin"];
};

const titleCase = (speciesId: string) =>
  speciesId
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

/** Only members with a usable set can be reloaded into the builder. */
const toSlots = (team: Record<string, unknown>[]): TeamSlot[] =>
  (team as StoredMember[]).flatMap((member) =>
    member.speciesId && member.set
      ? [
          {
            speciesId: member.speciesId,
            set: member.set,
            origin: member.origin ?? "generated",
            locked: member.origin === "selected",
          },
        ]
      : [],
  );

export default function SavedTeamList({
  teams,
}: {
  teams: SavedTeamSummary[];
}) {
  const router = useRouter();
  const replaceGenerated = useTeamStore((state) => state.replaceGenerated);
  const setFormatId = useTeamStore((state) => state.setFormatId);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  if (!teams.length)
    return (
      <div className="card card-pad empty-state">
        <p>
          No saved teams yet. Forge a team in the builder, then choose
          <strong> Save team</strong>.
        </p>
      </div>
    );

  const remove = async (id: string) => {
    setBusy(id);
    setError(undefined);
    try {
      const response = await fetch(`/api/vgc/teams/${id}`, {
        method: "DELETE",
      });
      if (!response.ok && response.status !== 404)
        throw new Error("Could not delete that team.");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not delete that team.",
      );
    } finally {
      setBusy(undefined);
    }
  };

  const load = (team: SavedTeamSummary) => {
    const slots = toSlots(team.team);
    if (!slots.length) {
      setError("That saved team has no readable sets.");
      return;
    }
    // setFormatId clears the slots, so it has to run first.
    setFormatId(team.formatId);
    replaceGenerated(slots);
    router.push("/builder");
  };

  return (
    <>
      {error && (
        <div className="format-notice" role="alert">
          {error}
        </div>
      )}
      <div className="saved-team-list">
        {teams.map((team) => (
          <article className="card card-pad saved-team" key={team.id}>
            <div className="saved-team-top">
              <div>
                <strong>
                  <Link
                    className="saved-team-link"
                    href={`/my-teams/${team.id}`}
                  >
                    {teamLabel(team)}
                  </Link>
                  {team.version > 1 && (
                    <i className="version-flag">v{team.version}</i>
                  )}
                </strong>
                <span className="header-meta">
                  {formatDate(team.createdAt)} · {team.mode} · confidence{" "}
                  {Math.round(team.confidence)}% · generator{" "}
                  {team.generatorVersion}
                </span>
              </div>
              <div className="inline-actions">
                <Link
                  className="button-ghost"
                  href={`/my-teams/${team.id}`}
                  aria-label={`Open ${teamLabel(team)}`}
                >
                  <NotebookPen size={14} /> Open
                </Link>
                <Link
                  className="button-ghost"
                  href={`/arena?team=${team.id}`}
                  aria-label={`Practise with ${teamLabel(team)}`}
                >
                  <Swords size={14} /> Practise
                </Link>
                <button className="button-ghost" onClick={() => load(team)}>
                  <Upload size={14} /> Load into builder
                </button>
                <button
                  className="button-ghost danger"
                  disabled={busy === team.id}
                  onClick={() => remove(team.id)}
                >
                  <Trash2 size={14} />
                  {busy === team.id ? "Deleting…" : "Delete"}
                </button>
              </div>
            </div>
            {team.notes && <p className="saved-team-notes">{team.notes}</p>}
            <div className="tag-list">
              {toSlots(team.team).map((slot) => (
                <span className="tag" key={slot.speciesId}>
                  {titleCase(slot.speciesId)}
                </span>
              ))}
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
