"use client";

import { useState } from "react";
import { CheckCircle2, CircleAlert, Info } from "lucide-react";
import { itemName, moveName } from "@/lib/pokemon/names";
import type { DrillScore } from "@/lib/arena/drills";
import type { BattleMember } from "@/lib/arena/types";

/**
 * The team-preview drill: pick four and order your leads, get graded, then play the
 * game you committed to.
 *
 * Full sets are shown for both sides because Open Team Sheets is in this format's
 * real ruleset — at a Reg M-B event you genuinely do see the opponent's items and
 * moves at preview, so hiding them here would be practising the wrong game.
 */

type Grade = { bring: DrillScore; leads?: DrillScore };

function Findings({ score }: { score: DrillScore }) {
  return (
    <>
      <div className="drill-score">
        <span className="drill-score-value">{score.score}</span>
        <span className="drill-score-headline">{score.headline}</span>
      </div>
      <ul className="drill-findings">
        {score.findings.map((finding) => (
          <li key={finding.label} className={`drill-${finding.verdict}`}>
            <span className="drill-icon">
              {finding.verdict === "good" ? (
                <CheckCircle2 size={13} />
              ) : finding.verdict === "warning" ? (
                <CircleAlert size={13} />
              ) : (
                <Info size={13} />
              )}
            </span>
            <span>
              <strong>{finding.label}</strong>
              <em className={`evidence evidence-${finding.evidence}`}>
                {finding.evidence}
              </em>
              <span className="drill-detail">{finding.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function TeamSheet({
  members,
  title,
  selectable,
  picked,
  leads,
  onToggle,
}: {
  members: BattleMember[];
  title: string;
  selectable?: boolean;
  picked?: string[];
  leads?: string[];
  onToggle?: (speciesId: string) => void;
}) {
  return (
    <div className="sheet">
      <p className="tiny-label">{title}</p>
      <div className="sheet-grid">
        {members.map((member) => {
          const order = picked?.indexOf(member.speciesId) ?? -1;
          const isLead = leads?.includes(member.speciesId);
          const body = (
            <>
              <span className="sheet-head">
                <strong>{member.displayName}</strong>
                {order >= 0 && (
                  <i className={`sheet-order${isLead ? " lead" : ""}`}>
                    {isLead ? "LEAD" : order + 1}
                  </i>
                )}
              </span>
              <span className="sheet-meta">
                {itemName(member.set.item)} · {member.set.ability} ·{" "}
                {member.set.nature}
              </span>
              <span className="sheet-moves">
                {member.set.moves.map((move) => (
                  <i key={move}>{moveName(move)}</i>
                ))}
              </span>
            </>
          );
          if (!selectable)
            return (
              <div className="sheet-card" key={member.speciesId}>
                {body}
              </div>
            );
          return (
            <button
              type="button"
              key={member.speciesId}
              className={`sheet-card selectable${order >= 0 ? " picked" : ""}`}
              aria-pressed={order >= 0}
              onClick={() => onToggle?.(member.speciesId)}
            >
              {body}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function PreviewDrill({
  battleId,
  maxChosen,
  myTeam,
  theirTeam,
  onCommitted,
}: {
  battleId: string;
  maxChosen: number;
  myTeam: BattleMember[];
  theirTeam: BattleMember[];
  onCommitted: () => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [grade, setGrade] = useState<Grade>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const toggle = (speciesId: string) =>
    setPicked((current) => {
      if (current.includes(speciesId))
        return current.filter((id) => id !== speciesId);
      if (current.length >= maxChosen) return current;
      return [...current, speciesId];
    });

  const complete = picked.length === maxChosen;
  const leads = picked.slice(0, 2);

  const grading = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch(`/api/vgc/arena/${battleId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "drill",
          picked,
          leads: leads.length === 2 ? leads : undefined,
        }),
      });
      const data = (await response.json()) as Grade & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Grading failed.");
      setGrade({ bring: data.bring, leads: data.leads });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Grading failed.");
    } finally {
      setBusy(false);
    }
  };

  const commit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      // Showdown's team command is 1-based indices into your own six, in lead order.
      const order = picked.map(
        (speciesId) =>
          myTeam.findIndex((member) => member.speciesId === speciesId) + 1,
      );
      const response = await fetch(`/api/vgc/arena/${battleId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "choice",
          command: `team ${order.join("")}`,
        }),
      });
      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        throw new Error(data.error ?? "Could not start the battle.");
      }
      onCommitted();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not start the battle.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="preview-layout">
      <div className="arena-panel">
        <h2>Team preview</h2>
        <p className="arena-help">
          Pick {maxChosen} in the order you want them, so your first two are
          your leads. Both team sheets are open, which is how Regulation M-B
          actually plays. You are graded on this decision before the battle
          starts — the point is to commit, not to test.
        </p>
        <TeamSheet
          title={`Their six · ${theirTeam.length}`}
          members={theirTeam}
        />
        <TeamSheet
          title={`Your six · pick ${maxChosen} (${picked.length} chosen)`}
          members={myTeam}
          selectable
          picked={picked}
          leads={leads}
          onToggle={toggle}
        />
        {error && (
          <p className="arena-notice" role="alert">
            {error}
          </p>
        )}
        <div className="move-actions">
          <button
            className="button-ghost"
            disabled={!complete || busy}
            onClick={grading}
          >
            {busy ? "Grading…" : "Grade my bring"}
          </button>
          <button
            className="primary-button"
            disabled={!complete || busy}
            onClick={commit}
          >
            Start the battle
          </button>
        </div>
      </div>

      {grade && (
        <div className="arena-panel drill-result">
          <h2>Your bring</h2>
          <Findings score={grade.bring} />
          {grade.leads && (
            <>
              <h2 className="drill-second">Your leads</h2>
              <Findings score={grade.leads} />
            </>
          )}
          <p className="arena-caveat">{grade.bring.caveat}</p>
        </div>
      )}
    </div>
  );
}
