import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/auth";
import { signInWithGoogle } from "@/lib/auth-actions";
import { ShaderBackground } from "@/components/landing/ShaderBackground";
import { LiveClock } from "@/components/landing/LiveClock";
import { ProductTour } from "@/components/landing/ProductTour";
import { CodeCard } from "@/components/landing/CodeCard";
import { BentoSpotlight } from "@/components/landing/BentoSpotlight";
import "./landing.css";

export const metadata: Metadata = {
  title: "AgentAudit: see what your AI agents do",
  description:
    "Observability, security and human approval for AI agents. Trace every tool call, catch dangerous ones, and stop them before they run.",
  openGraph: {
    type: "website",
    title: "AgentAudit: see what your AI agents do",
    description:
      "Observability, security and human approval for AI agents. Trace every tool call, catch dangerous ones, and stop them before they run.",
    siteName: "AgentAudit",
  },
  twitter: {
    card: "summary_large_image",
    title: "AgentAudit: see what your AI agents do",
    description:
      "Observability, security and human approval for AI agents. Trace every tool call, catch dangerous ones, and stop them before they run.",
  },
};

function AuthActionButton({ isSignedIn }: { isSignedIn: boolean }) {
  if (isSignedIn) {
    return (
      <Link className="btn" href="/dashboard">
        Open dashboard
      </Link>
    );
  }

  return (
    <form action={signInWithGoogle} style={{ display: "inline" }}>
      <button type="submit" className="btn">
        Sign in with Google
      </button>
    </form>
  );
}

export default async function HomePage() {
  const session = await auth();
  const isSignedIn = !!session?.user;

  return (
    <div className="landing-root">
      <a className="skip" href="#story">
        Skip to the product tour
      </a>

      <ShaderBackground />

      <nav aria-label="Main">
        <b>AgentAudit</b>
        <a href="#story">How it works</a>
        <a href="#features">Features</a>
        <a href="#cta">Limits</a>
        <AuthActionButton isSignedIn={isSignedIn} />
      </nav>

      <LiveClock />

      <header className="hero" data-scene="hero">
        <div>
          <h1>
            See what your AI agents do.
            <span>Stop them when they shouldn&apos;t.</span>
          </h1>
          <p>
            AgentAudit records every model call and tool call your agents make,
            flags the dangerous ones, and holds sensitive actions until a human
            says yes.
          </p>
          <div className="row">
            <AuthActionButton isSignedIn={isSignedIn} />
            <a className="btn ghost" href="#story">
              Watch an attack get stopped
            </a>
          </div>
          <p className="hint">Works with any agent. TypeScript SDK today.</p>
        </div>
      </header>

      <main>
        <ProductTour />

        <section className="pad" aria-labelledby="sdk">
          <div className="cols">
            <div>
              <h2 className="big" id="sdk">
                Wrap your tools. Keep your framework.
              </h2>
              <p>
                Three calls instrument an agent. There is nothing to rewrite,
                and it does not care whether you use LangChain, a custom loop
                or something else.
              </p>
            </div>
            <CodeCard />
          </div>
        </section>

        <section
          className="pad"
          id="features"
          data-scene="aurora"
          aria-labelledby="ft"
        >
          <h2 className="big" id="ft">
            Everything an agent does,
            <br />
            on one screen you can trust.
          </h2>
          <BentoSpotlight />
        </section>

        <section id="cta" data-scene="sunrise" aria-labelledby="ct">
          <div>
            <h2 className="big" id="ct">
              Agents are getting more autonomous. Oversight should too.
            </h2>
            <p>
              AgentAudit controls agents that use its SDK. An agent that
              bypasses the SDK cannot be intercepted, so gateway-level
              enforcement is next on the roadmap.
            </p>
            <div className="row">
              <AuthActionButton isSignedIn={isSignedIn} />
              <a
                className="btn ghost"
                href="https://github.com/Subha1818/AgentAudit"
              >
                View the code
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer>
        <span>Built by Team PARALLAX</span>
        <span>Emerging Technology</span>
      </footer>
    </div>
  );
}
