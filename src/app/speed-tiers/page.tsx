import Link from "next/link";
import { ArrowRight } from "lucide-react";
import AppNav from "@/components/shell/app-nav";
import SpeedTierExplorer from "@/components/speed/speed-tier-explorer";
import { activeFormat } from "@/data/formats";
import { loadDatabaseSnapshot } from "@/lib/competitive/database-snapshot";
import { buildSpeedTiers } from "@/lib/speed/tiers";
import { requireUser } from "@/server/session";

export const metadata = { title: "Speed tiers · VGC Forge" };

export default async function SpeedTiersPage() {
  const user = await requireUser("/speed-tiers");
  const snapshot = await loadDatabaseSnapshot(activeFormat.id);
  const dataset = snapshot?.datasets[0];
  // Speed tiers need real base stats and real observed spreads. The offline
  // sandbox snapshot has neither, so the page says so rather than inventing a
  // table that would be memorised and wrong.
  const rows = snapshot ? buildSpeedTiers(snapshot) : [];
  return (
    <div className="app-shell">
      <AppNav email={user.email} />
      <main className="builder-wrap">
        <div className="page-intro">
          <div>
            <p className="eyebrow">SPEED TIERS · {activeFormat.game}</p>
            <h1>Know who moves first.</h1>
            <p>
              The one table worth memorising for a regulation. Every legal
              Pokémon at its most-used spread, with the speed control that
              actually decides games layered on top.
            </p>
          </div>
          <Link href="/builder" className="button-ghost">
            Open builder <ArrowRight size={14} />
          </Link>
        </div>
        {rows.length === 0 ? (
          <div className="card card-pad empty-state">
            <p>
              No verified Champions dataset is imported yet, so there is no
              speed table to show. Run <code>pnpm sync:champions-data</code> and
              reload.
            </p>
          </div>
        ) : (
          <SpeedTierExplorer
            rows={rows}
            datasetLabel={
              dataset
                ? `${dataset.month} ladder data at ${dataset.ratingCutoff}+`
                : "the current dataset"
            }
          />
        )}
      </main>
    </div>
  );
}
