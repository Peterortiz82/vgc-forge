"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Save } from "lucide-react";

/**
 * Inline name + notes editor for a saved team. PATCHes and then refreshes the
 * server tree, matching how delete already works in the locker rather than
 * introducing a second mutation idiom.
 */
export default function TeamNotes({
  teamId,
  initialName,
  initialNotes,
  derivedName,
}: {
  teamId: string;
  initialName: string | null;
  initialNotes: string | null;
  /** Shown as the placeholder, so clearing the field is visibly a fallback. */
  derivedName: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName ?? "");
  const [notes, setNotes] = useState(initialNotes ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  );
  const [error, setError] = useState<string>();

  const dirty = name !== (initialName ?? "") || notes !== (initialNotes ?? "");

  const save = async () => {
    setState("saving");
    setError(undefined);
    try {
      const response = await fetch(`/api/vgc/teams/${teamId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name.trim(), notes }),
      });
      if (!response.ok) throw new Error("Could not save those changes.");
      setState("saved");
      router.refresh();
    } catch (caught) {
      setState("error");
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not save those changes.",
      );
    }
  };

  return (
    <div className="card card-pad">
      <div className="section-heading">
        <h2>Notes</h2>
        {state === "saved" && !dirty && (
          <span className="status-pill">
            <Check size={11} /> Saved
          </span>
        )}
      </div>
      <label className="field">
        <span>Team name</span>
        <input
          type="text"
          value={name}
          maxLength={120}
          placeholder={derivedName}
          onChange={(event) => {
            setName(event.target.value);
            setState("idle");
          }}
        />
      </label>
      <label className="field">
        <span>What you learned</span>
        <textarea
          className="team-notes-input"
          value={notes}
          rows={6}
          maxLength={4000}
          placeholder="Leads that worked, matchups that did not, spread changes to try next time."
          onChange={(event) => {
            setNotes(event.target.value);
            setState("idle");
          }}
        />
      </label>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <div className="set-actions">
        <button
          className="primary-button"
          disabled={!dirty || state === "saving"}
          onClick={save}
        >
          <Save size={14} />
          {state === "saving" ? "Saving…" : "Save notes"}
        </button>
      </div>
    </div>
  );
}
