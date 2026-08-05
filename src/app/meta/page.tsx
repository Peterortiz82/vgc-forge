import Link from "next/link";
import { ArrowRight } from "lucide-react";
import AppNav from "@/components/shell/app-nav";
import UsageExplorer from "@/components/meta/usage-explorer";
import { activeFormat } from "@/data/formats";
import {
  countLegalSpecies,
  currentDataset,
  listUsageLeaders,
} from "@/lib/competitive/usage-queries";
import { requireUser } from "@/server/session";
import { formatCount } from "@/lib/format";

export const metadata = { title: "Meta explorer · VGC Forge" };

export default async function MetaPage() {
  const user = await requireUser("/meta");
  const dataset = await currentDataset(activeFormat.id);
  const [leaders, legalCount] = dataset
    ? await Promise.all([
        listUsageLeaders(dataset, { limit: 120 }),
        countLegalSpecies(activeFormat.id),
      ])
    : [[], 0];
  return (
    <div className="app-shell">
      <AppNav email={user.email} />
      <main className="builder-wrap">
        <div className="page-intro">
          <div>
            <p className="eyebrow">META EXPLORER · {activeFormat.game}</p>
            <h1>What the ladder is actually doing.</h1>
            <p>
              {dataset
                ? `${leaders.length} of ${legalCount} legal species, ranked by usage across ${formatCount(dataset.sampleSize)} teams. Items, moves, spreads, teammates and checks straight from the imported dataset.`
                : "Usage evidence for the current regulation, straight from the imported dataset."}
            </p>
          </div>
          <Link href="/speed-tiers" className="button-ghost">
            Speed tiers <ArrowRight size={14} />
          </Link>
        </div>
        {!dataset || leaders.length === 0 ? (
          <div className="card card-pad empty-state">
            <p>
              No verified Champions dataset is imported yet. Run{" "}
              <code>pnpm sync:champions-data</code> and reload.
            </p>
          </div>
        ) : (
          <UsageExplorer
            formatId={activeFormat.id}
            leaders={leaders}
            datasetLabel={`${dataset.month} ladder data at ${dataset.ratingCutoff}+, ${formatCount(dataset.sampleSize)} teams`}
          />
        )}
      </main>
    </div>
  );
}
