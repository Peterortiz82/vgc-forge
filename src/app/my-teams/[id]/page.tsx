import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Swords, Upload } from "lucide-react";
import AppNav from "@/components/shell/app-nav";
import BenchmarkPanel from "@/components/builder/benchmarks";
import TeamNotes from "@/components/teams/team-notes";
import SavedPlaybook from "@/components/teams/saved-playbook";
import { loadSnapshotForDataset } from "@/lib/competitive/database-snapshot";
import { threatsFromSnapshot } from "@/lib/damage/benchmarks";
import { cachedBenchmarks } from "@/lib/damage/cache";
import { slotsFromStoredTeam } from "@/lib/playbook/regenerate";
import { abilityName, itemName, moveName } from "@/lib/pokemon/names";
import { STAT_KEYS, computeStats, statLabel } from "@/lib/pokemon/stats";
import { getTeamDetail, teamLabel } from "@/lib/user/teams";
import { requireUser } from "@/server/session";
import type { SetBenchmarks } from "@/lib/damage/benchmarks";
import { formatCount, formatDate } from "@/lib/format";

export const metadata = { title: "Saved team · VGC Forge" };

/** Percentages read better than the generator's 0-1 weights. */
const percent = (value: number) => `${Math.round(value * 100)}%`;

export default async function SavedTeamPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser(`/my-teams/${id}`);
  const detail = await getTeamDetail(user.id, id);
  // A team belonging to someone else reads as missing, matching the API.
  if (!detail) notFound();

  const { team, scores, validation, dataset, versions } = detail;
  const slots = slotsFromStoredTeam(team.team);
  const label = teamLabel(team);
  const scoreByPokemon = new Map(
    scores.map((score) => [score.pokemonId, score]),
  );

  // Benchmarks and profiles come from the dataset this team was generated from,
  // not the newest one, so the numbers match what it was built against.
  const snapshot = await loadSnapshotForDataset(team.datasetId);
  const profileById = new Map(
    (snapshot?.profiles ?? []).map((profile) => [profile.speciesId, profile]),
  );
  const threats = snapshot ? threatsFromSnapshot(snapshot, 6) : [];
  const benchmarks = new Map<string, SetBenchmarks>();
  if (snapshot) {
    for (const slot of slots) {
      const profile = profileById.get(slot.speciesId);
      if (!profile) continue;
      benchmarks.set(
        slot.speciesId,
        cachedBenchmarks(
          team.datasetId,
          team.formatId,
          { profile, set: slot.set },
          threats,
          3,
        ),
      );
    }
  }

  return (
    <div className="app-shell">
      <AppNav email={user.email} />
      <main className="builder-wrap">
        <div className="page-intro">
          <div>
            <p className="eyebrow">
              <Link className="crumb" href="/my-teams">
                <ArrowLeft size={11} /> TEAM LOCKER
              </Link>
            </p>
            <h1>{label}</h1>
            <p>
              Saved {formatDate(team.createdAt)} · {team.mode} · version{" "}
              {team.version} · generator {team.generatorVersion} · confidence{" "}
              {Math.round(team.confidence)}%
            </p>
          </div>
          <div className="inline-actions">
            <Link className="button-ghost" href={`/arena?team=${team.id}`}>
              <Swords size={14} /> Practise this team
            </Link>
            <Link className="button-ghost" href="/builder">
              <Upload size={14} /> Builder
            </Link>
          </div>
        </div>

        <div className="locker-grid">
          <div className="locker-main">
            <div className="card card-pad">
              <div className="section-heading">
                <h2>Why this team</h2>
                <span className="header-meta">
                  from the stored score breakdown
                </span>
              </div>
              {scores.length === 0 ? (
                <p className="usage-help">
                  This team was saved without a per-member breakdown — its
                  anchor was chosen by you, so only generated teammates carry
                  scores.
                </p>
              ) : (
                <ul className="score-list">
                  {scores.map((score) => {
                    const profile = profileById.get(score.pokemonId);
                    const top = Object.entries(score.breakdown)
                      .filter(([, value]) => value > 0)
                      .sort(([, a], [, b]) => b - a)
                      .slice(0, 4);
                    return (
                      <li key={score.pokemonId} className="score-row">
                        <div className="score-head">
                          <strong>
                            {profile?.displayName ?? score.pokemonId}
                          </strong>
                          <span className="score-value">
                            {score.score.toFixed(1)}
                          </span>
                        </div>
                        {score.reasons[0] && (
                          <p className="score-reason">{score.reasons[0]}</p>
                        )}
                        <ul className="score-factors">
                          {top.map(([factor, value]) => (
                            <li key={factor}>
                              <span>{factor.replace(/([A-Z])/g, " $1")}</span>
                              <i>
                                <b
                                  style={{ width: percent(Math.min(1, value)) }}
                                />
                              </i>
                              <em>{value.toFixed(2)}</em>
                            </li>
                          ))}
                        </ul>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <SavedPlaybook teamId={team.id} />

            <div className="card card-pad">
              <div className="section-heading">
                <h2>The team</h2>
                <span className="header-meta">
                  {slots.length} members · benchmarks vs the top{" "}
                  {threats.length} threats
                </span>
              </div>
              <div className="set-list locker-sets">
                {slots.map((slot) => {
                  const profile = profileById.get(slot.speciesId);
                  const stats = profile
                    ? computeStats(profile.baseStats, {
                        nature: slot.set.nature,
                        evs: slot.set.evs,
                      })
                    : undefined;
                  const memberScore = scoreByPokemon.get(slot.speciesId);
                  return (
                    <article className="set-card" key={slot.speciesId}>
                      <div className="set-top">
                        <div>
                          <h3>{profile?.displayName ?? slot.speciesId}</h3>
                          <p>
                            {slot.origin === "selected"
                              ? "Your selected core"
                              : "Recommended teammate"}
                          </p>
                        </div>
                        <span className="confidence">
                          {slot.set.confidence}
                        </span>
                      </div>
                      <div className="set-meta">
                        <span>
                          Item<strong>{itemName(slot.set.item)}</strong>
                        </span>
                        <span>
                          Ability
                          <strong>{abilityName(slot.set.ability)}</strong>
                        </span>
                        <span>
                          Nature<strong>{slot.set.nature}</strong>
                        </span>
                        <span>
                          Score
                          <strong>
                            {memberScore ? memberScore.score.toFixed(1) : "—"}
                          </strong>
                        </span>
                      </div>
                      {stats && (
                        <div className="stat-strip">
                          {STAT_KEYS.map((key) => (
                            <span key={key}>
                              {statLabel(key)}
                              <strong>{stats[key]}</strong>
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="moves">
                        {slot.set.moves.map((move) => (
                          <span className="move" key={move}>
                            {moveName(move)}
                          </span>
                        ))}
                      </div>
                      {slot.recommendationReason && (
                        <div className="set-reason">
                          {slot.recommendationReason}
                        </div>
                      )}
                      <BenchmarkPanel
                        benchmarks={benchmarks.get(slot.speciesId)}
                      />
                    </article>
                  );
                })}
              </div>
            </div>
          </div>

          <aside className="locker-rail">
            <TeamNotes
              teamId={team.id}
              initialName={team.name}
              initialNotes={team.notes}
              derivedName={label}
            />

            <div className="card card-pad">
              <h2>Legality snapshot</h2>
              {validation ? (
                <>
                  <p
                    className={`status-pill${validation.valid ? "" : " status-bad"}`}
                  >
                    {validation.valid
                      ? "Legal when saved"
                      : `${validation.issues.length} issue${validation.issues.length === 1 ? "" : "s"}`}
                  </p>
                  {!validation.valid && (
                    <ul className="issue-list">
                      {validation.issues.slice(0, 6).map((issue, index) => (
                        <li key={index}>
                          {typeof issue.message === "string"
                            ? issue.message
                            : JSON.stringify(issue)}
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="usage-help rules-hash">
                    Checked by {validation.validator} on{" "}
                    {formatDate(validation.validatedAt)}, pinned to rules hash{" "}
                    <code>{validation.rulesHash.slice(0, 12)}…</code>
                  </p>
                </>
              ) : (
                <p className="usage-help">
                  No validation snapshot was stored for this team.
                </p>
              )}
            </div>

            <div className="card card-pad">
              <h2>Evidence</h2>
              {dataset ? (
                <ul className="meta-list">
                  <li>
                    <span>Month</span>
                    <strong>{dataset.month}</strong>
                  </li>
                  <li>
                    <span>Rating cutoff</span>
                    <strong>{dataset.ratingCutoff}+</strong>
                  </li>
                  <li>
                    <span>Sample</span>
                    <strong>{formatCount(dataset.sampleSize)}</strong>
                  </li>
                  <li>
                    <span>Dataset</span>
                    <strong>{dataset.status}</strong>
                  </li>
                </ul>
              ) : (
                <p className="usage-help">
                  The dataset this team was generated from is no longer present,
                  so its evidence cannot be shown.
                </p>
              )}
            </div>

            {versions.length > 1 && (
              <div className="card card-pad">
                <h2>Version history</h2>
                <ol className="version-list">
                  {versions.map((version) => (
                    <li
                      key={version.id}
                      className={version.id === team.id ? "current" : undefined}
                    >
                      <Link href={`/my-teams/${version.id}`}>
                        v{version.version}
                        <span>
                          {formatDate(version.createdAt)} · score{" "}
                          {version.score.toFixed(1)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
