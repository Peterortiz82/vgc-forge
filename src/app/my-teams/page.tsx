import Link from "next/link";
import { ArrowRight } from "lucide-react";
import AppNav from "@/components/shell/app-nav";
import SavedTeamList from "@/components/teams/saved-team-list";
import { listGeneratedTeams } from "@/lib/user/teams";
import { requireUser } from "@/server/session";

export const metadata = { title: "My teams · VGC Forge" };

export default async function MyTeamsPage() {
  const user = await requireUser("/my-teams");
  const teams = await listGeneratedTeams(user.id);
  return (
    <div className="app-shell">
      <AppNav email={user.email} />
      <main className="builder-wrap">
        <div className="page-intro">
          <div>
            <p className="eyebrow">TEAM LOCKER</p>
            <h1>My teams.</h1>
            <p>
              Every saved team keeps the dataset, score breakdown, and legality
              result it was generated from.
            </p>
          </div>
          <Link href="/builder" className="button-ghost">
            Open builder <ArrowRight size={14} />
          </Link>
        </div>
        <SavedTeamList teams={teams} />
      </main>
    </div>
  );
}
