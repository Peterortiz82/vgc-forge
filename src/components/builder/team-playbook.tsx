"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Database,
  Download,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { TeamPlaybook } from "@/types/domain";

export function TeamPlaybookFeature({ playbook }: { playbook: TeamPlaybook }) {
  const [open, setOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string>();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const download = async () => {
    setDownloading(true);
    setDownloadError(undefined);
    try {
      const response = await fetch("/api/vgc/playbook/pdf", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ playbook }),
      });
      if (!response.ok) throw new Error("Download failed");
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "vgc-forge-team-playbook.pdf";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      setDownloadError("The PDF could not be generated. Please try again.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <>
      <section
        className="card playbook-callout"
        aria-labelledby="playbook-callout-title"
      >
        <div className="playbook-callout-icon">
          <BookOpen size={22} />
        </div>
        <div className="playbook-callout-copy">
          <p className="eyebrow">PRACTICE &amp; PREPARATION</p>
          <h2 id="playbook-callout-title">Your Team Playbook is ready.</h2>
          <p>
            {playbook.subtitle}. Review suggested leads, role-by-role guidance,
            matchup plans, and safe defensive pivots.
          </p>
        </div>
        <div className="playbook-callout-actions">
          <button
            className="button-ghost playbook-view-button"
            onClick={() => setOpen(true)}
          >
            <BookOpen size={15} /> View playbook
          </button>
          <button
            className="primary-button playbook-download-button"
            onClick={download}
            disabled={downloading}
          >
            <Download size={15} />{" "}
            {downloading ? "Preparing PDF…" : "Download PDF"}
          </button>
        </div>
        {downloadError && (
          <p className="playbook-download-error" role="alert">
            {downloadError}
          </p>
        )}
      </section>

      {open && (
        <div
          className="playbook-modal-backdrop"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) setOpen(false);
          }}
        >
          <article
            className="playbook-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="playbook-title"
          >
            <header className="playbook-modal-header">
              <div>
                <p className="eyebrow">VGC FORGE · TEAM PLAYBOOK</p>
                <h2 id="playbook-title">{playbook.subtitle}</h2>
                <p>{playbook.formatName}</p>
              </div>
              <div className="playbook-modal-actions">
                <button
                  className="primary-button"
                  onClick={download}
                  disabled={downloading}
                >
                  <Download size={15} />{" "}
                  {downloading ? "Preparing…" : "Download PDF"}
                </button>
                <button
                  className="icon-button playbook-close"
                  aria-label="Close playbook"
                  onClick={() => setOpen(false)}
                >
                  <X size={18} />
                </button>
              </div>
            </header>

            <div className="playbook-modal-body">
              <section className="playbook-hero">
                <div>
                  <span className="playbook-kicker">How this team wins</span>
                  <p className="playbook-summary">
                    {playbook.identity.summary}
                  </p>
                  <p>
                    {playbook.identity.speedPlan} {playbook.identity.riskPlan}
                  </p>
                </div>
                <div className="playbook-win-conditions">
                  <span className="playbook-kicker">Win conditions</span>
                  {playbook.identity.winConditions.map((condition) => (
                    <span key={condition}>
                      <CheckCircle2 size={14} /> {condition}
                    </span>
                  ))}
                </div>
              </section>

              <section className="playbook-section">
                <div className="playbook-section-heading">
                  <div>
                    <span className="playbook-step">01</span>
                    <h3>Know every job</h3>
                  </div>
                  <p>The role each exact set plays in the overall plan.</p>
                </div>
                <div className="playbook-member-grid">
                  {playbook.members.map((member) => (
                    <article className="playbook-member" key={member.speciesId}>
                      <div className="playbook-member-top">
                        <h4>{member.name}</h4>
                        <span>{member.roles[0] ?? "Flexible"}</span>
                      </div>
                      <p className="playbook-member-meta">
                        {member.item} · {member.ability}
                      </p>
                      <div className="playbook-moves">
                        {member.moves.map((move) => (
                          <span key={move}>{move}</span>
                        ))}
                      </div>
                      <p>{member.job}</p>
                    </article>
                  ))}
                </div>
              </section>

              <section className="playbook-section">
                <div className="playbook-section-heading">
                  <div>
                    <span className="playbook-step">02</span>
                    <h3>Suggested leads</h3>
                  </div>
                  <p>
                    Derived starting points - always confirm them against the
                    opposing team sheet.
                  </p>
                </div>
                <div className="playbook-lead-grid">
                  {playbook.suggestedLeads.map((lead) => (
                    <article
                      className="playbook-lead"
                      key={lead.names.join("-")}
                    >
                      <span className="playbook-kicker">{lead.title}</span>
                      <h4>
                        {lead.names[0]} <i>+</i> {lead.names[1]}
                      </h4>
                      <p>{lead.purpose}</p>
                      <strong>{lead.useWhen}</strong>
                    </article>
                  ))}
                </div>
                <p className="playbook-evidence-note">
                  <Sparkles size={13} /> Suggested leads are strategy
                  recommendations, not observed lead-frequency claims.
                </p>
              </section>

              <section className="playbook-section">
                <div className="playbook-section-heading">
                  <div>
                    <span className="playbook-step">03</span>
                    <h3>Adapt by matchup</h3>
                  </div>
                  <p>
                    Short decision rules for the major ways opposing teams apply
                    pressure.
                  </p>
                </div>
                <div className="playbook-matchup-grid">
                  {playbook.matchups.map((matchup) => (
                    <details key={matchup.title} open>
                      <summary>{matchup.title}</summary>
                      <p>{matchup.plan}</p>
                      {!!matchup.tools.length && (
                        <div className="playbook-tool-list">
                          {matchup.tools.map((tool) => (
                            <span key={tool}>{tool}</span>
                          ))}
                        </div>
                      )}
                    </details>
                  ))}
                </div>
              </section>

              <section className="playbook-section playbook-pressure-section">
                <div className="playbook-section-heading">
                  <div>
                    <span className="playbook-step">04</span>
                    <h3>Protect your switches</h3>
                  </div>
                  <p>
                    Canonical type matchups for the exact six, before coverage
                    moves or boosts.
                  </p>
                </div>
                <div className="playbook-pressure-table">
                  {playbook.pressureMap.map((pressure) => (
                    <div className="playbook-pressure-row" key={pressure.type}>
                      <span
                        className={`type-chip pressure-${pressure.severity}`}
                      >
                        {pressure.type}
                      </span>
                      <p>
                        <strong>Weak:</strong>{" "}
                        {pressure.weakNames.join(", ") || "None"}
                      </p>
                      <p>
                        <strong>Safe pivots:</strong>{" "}
                        {pressure.safeSwitches.join(", ") || "None detected"}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              <section className="playbook-section playbook-final-grid">
                <div>
                  <div className="playbook-section-heading">
                    <div>
                      <span className="playbook-step">05</span>
                      <h3>Team Preview</h3>
                    </div>
                  </div>
                  <ol className="playbook-checklist">
                    {playbook.previewChecklist.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ol>
                </div>
                <aside className="playbook-provenance">
                  <h3>Evidence key</h3>
                  {playbook.provenance.map((entry) => (
                    <div key={entry.kind}>
                      {entry.kind === "verified" ? (
                        <ShieldCheck size={15} />
                      ) : entry.kind === "observed" ? (
                        <Database size={15} />
                      ) : (
                        <Sparkles size={15} />
                      )}
                      <p>
                        <strong>{entry.label}</strong>
                        <span>{entry.detail}</span>
                      </p>
                    </div>
                  ))}
                </aside>
              </section>
            </div>
            <footer className="playbook-modal-footer">
              {playbook.disclaimer}
            </footer>
          </article>
        </div>
      )}
    </>
  );
}
