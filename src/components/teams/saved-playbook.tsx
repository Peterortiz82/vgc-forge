"use client";

import { useState } from "react";
import { BookOpen } from "lucide-react";
import { TeamPlaybookFeature } from "@/components/builder/team-playbook";
import type { TeamPlaybook } from "@/types/domain";

/**
 * Regenerates a saved team's playbook on demand.
 *
 * Fetched rather than server-rendered because building it loads the team's whole
 * original dataset snapshot, which is wasted work for a panel most visits never
 * open. Reuses the builder's playbook modal so there is one renderer.
 */
export default function SavedPlaybook({ teamId }: { teamId: string }) {
  const [playbook, setPlaybook] = useState<TeamPlaybook>();
  const [assumed, setAssumed] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState<string>();

  const load = async () => {
    setState("loading");
    setError(undefined);
    try {
      const response = await fetch(`/api/vgc/teams/${teamId}/playbook`);
      const payload = (await response.json()) as {
        playbook?: TeamPlaybook;
        preferencesAssumed?: boolean;
        error?: string;
      };
      if (!response.ok || !payload.playbook)
        throw new Error(payload.error ?? "Could not rebuild the playbook.");
      setPlaybook(payload.playbook);
      setAssumed(!!payload.preferencesAssumed);
      setState("idle");
    } catch (caught) {
      setState("error");
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not rebuild the playbook.",
      );
    }
  };

  if (playbook)
    return (
      <>
        {assumed && (
          <div className="format-notice">
            This team was saved before Forge stored generation preferences, so
            the playbook was rebuilt with neutral settings.
          </div>
        )}
        <TeamPlaybookFeature playbook={playbook} />
      </>
    );

  return (
    <div className="card card-pad">
      <div className="section-heading">
        <h2>Team playbook</h2>
      </div>
      <p className="usage-help">
        Rebuild the leads, matchup plans and pressure map for this team from the
        exact dataset it was generated against.
      </p>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <div className="set-actions">
        <button
          className="button-ghost"
          onClick={load}
          disabled={state === "loading"}
        >
          <BookOpen size={14} />
          {state === "loading" ? "Rebuilding…" : "Rebuild playbook"}
        </button>
      </div>
    </div>
  );
}
