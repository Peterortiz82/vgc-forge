import Link from "next/link";
import { ArrowRight, BarChart3, Sparkles, Swords } from "lucide-react";
export default function Home() {
  return (
    <main className="landing">
      <div className="landing-glow" />
      <nav className="topbar landing-nav">
        <Link href="/" className="brand">
          <span className="brand-mark">✦</span>
          <span>
            VGC <i>Forge</i>
          </span>
        </Link>
        <Link href="/builder" className="text-link">
          Open builder <ArrowRight size={16} />
        </Link>
      </nav>
      <section className="hero">
        <p className="eyebrow">COMPETITIVE TEAM-BUILDING, EXPLAINED</p>
        <h1>
          Build around
          <br />
          <em>your favorites.</em>
        </h1>
        <p className="hero-copy">
          Choose one Pokémon and generate a complete Champions Regulation M-B
          team from verified legality and current high-rated battle evidence.
        </p>
        <Link href="/builder" className="primary-button hero-button">
          Start building <ArrowRight size={18} />
        </Link>
        <div className="landing-cards">
          <div>
            <Sparkles size={20} />
            <strong>Deterministic recommendations</strong>
            <span>
              Every choice comes with reasons, cautions, and a clear scoring
              trail.
            </span>
          </div>
          <div>
            <BarChart3 size={20} />
            <strong>Understand your team</strong>
            <span>
              See roles, shared weaknesses, speed control, and suggested leads.
            </span>
          </div>
          <div>
            <Swords size={20} />
            <strong>Ready to export</strong>
            <span>
              Move from idea to a clean Pokémon Showdown import in one click.
            </span>
          </div>
        </div>
      </section>
      <p className="landing-note">
        Unofficial fan-made tool · official rules · PostgreSQL evidence ·
        Pokémon Showdown final validation
      </p>
    </main>
  );
}
