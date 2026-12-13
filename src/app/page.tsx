import type { Metadata } from "next";
import dynamic from "next/dynamic";
import Link from "next/link";
import { auth } from "@/auth";
import { signInWithGoogle } from "@/lib/auth-actions";
import { ShaderBackground } from "@/components/landing/ShaderBackground";
import { LandingNav } from "@/components/landing/LandingNav";
import { LiveClock } from "@/components/landing/LiveClock";
import "./landing.css";

const ProductTour = dynamic(() =>
  import("@/components/landing/ProductTour").then((m) => m.ProductTour)
);
const ConnectTerminal = dynamic(() =>
  import("@/components/landing/ConnectTerminal").then((m) => m.ConnectTerminal)
);
const SpendBarsFragment = dynamic(() =>
  import("@/components/landing/ShownFragments").then(
    (m) => m.SpendBarsFragment
  )
);
const ReplayScrubberFragment = dynamic(() =>
  import("@/components/landing/ShownFragments").then(
    (m) => m.ReplayScrubberFragment
  )
);
const FaqAccordion = dynamic(() =>
  import("@/components/landing/FaqAccordion").then((m) => m.FaqAccordion)
);

export const metadata: Metadata = {
  title: "AgentAudit: see what your agents do",
  description:
    "Observability, security and human approval for AI agents. Trace every tool call, catch dangerous ones, and stop them before they run.",
  openGraph: {
    type: "website",
    title: "AgentAudit: see what your agents do",
    description:
      "Observability, security and human approval for AI agents. Trace every tool call, catch dangerous ones, and stop them before they run.",
    siteName: "AgentAudit",
  },
  twitter: {
    card: "summary_large_image",
    title: "AgentAudit: see what your agents do",
    description:
      "Observability, security and human approval for AI agents. Trace every tool call, catch dangerous ones, and stop them before they run.",
  },
};

function HeroPrimaryButton({ isSignedIn }: { isSignedIn: boolean }) {
  if (isSignedIn) {
    return (
      <Link className="btn hero-cta" href="/dashboard">
        Open dashboard
      </Link>
    );
  }

  return (
    <form action={signInWithGoogle} style={{ display: "inline" }}>
      <button type="submit" className="btn hero-cta">
        Sign in with Google
      </button>
    </form>
  );
}

function ClosingActions({ isSignedIn }: { isSignedIn: boolean }) {
  if (isSignedIn) {
    return (
      <div className="row">
        <Link className="btn hero-cta" href="/dashboard">
          Open dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="row">
      <form action={signInWithGoogle} style={{ display: "inline" }}>
        <button type="submit" className="btn hero-cta">
          Sign in with Google
        </button>
      </form>
      <Link className="btn ghost hero-cta" href="/dashboard" prefetch={false}>
        Dashboard
      </Link>
    </div>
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

      <LandingNav isSignedIn={isSignedIn} signInAction={signInWithGoogle} />

      <LiveClock />

      {/* 1. Hero (only 3 things: wordmark, sub-line, 1 cream pill button) */}
      <header className="hero" data-scene="0">
        <div className="hero-inner">
          <h1 className="hero-wordmark" data-hero-wordmark>
            AgentAudit
          </h1>
          <p className="hero-sub">See what your agents do.</p>
          <HeroPrimaryButton isSignedIn={isSignedIn} />
        </div>
      </header>

      <main>
        {/* 2. Statement */}
        <section
          className="statement"
          data-scene="0.8"
          aria-label="Problem statement"
        >
          <div>
            <h2>
              Agents now send emails, run code and change data.
              <span>Almost nobody watches.</span>
            </h2>
          </div>
        </section>

        {/* 3. Product tour (Observe 1-2, Detect 2-3, Control 3-3.6) */}
        <ProductTour />

        {/* 4. Connect */}
        <section
          className="pad"
          data-scene="3.9"
          aria-labelledby="connect-heading"
        >
          <div className="container connect-grid">
            <div>
              <h2 className="big" id="connect-heading">
                Three lines to connect.
              </h2>
              <div className="connect-steps">
                <div>
                  <span>1.</span>Install the SDK
                </div>
                <div>
                  <span>2.</span>Wrap your tools
                </div>
                <div>
                  <span>3.</span>Watch the runs
                </div>
              </div>
            </div>
            <ConnectTerminal />
          </div>
        </section>

        {/* 5. Shown, not told */}
        <section
          className="pad"
          data-scene="4.2"
          aria-label="Product capabilities"
        >
          <div className="container shown-list">
            <div className="shown-row">
              <div className="shown-copy">
                <h2 className="big">Know what it costs.</h2>
                <p>
                  Track USD spend by model and agent, and separate productive
                  runs from wasted spend on failed or blocked ones.
                </p>
              </div>
              <SpendBarsFragment />
            </div>

            <div className="shown-row alt">
              <div className="shown-copy">
                <h2 className="big">Understand every incident.</h2>
                <p>
                  System-verified outcome facts anchor every AI root-cause
                  summary so blocked attacks are never reported as leaks.
                </p>
              </div>
              <div className="frag" aria-label="Incident outcome summary">
                <div className="outcome-strip">
                  Contained: send_email was denied by a reviewer. No data left
                  the system.
                </div>
                <p className="analysis-lines">
                  Prompt injection in read_file output at step #2 triggered a
                  credential read, then send_email was blocked before execution.
                </p>
              </div>
            </div>

            <div className="shown-row">
              <div className="shown-copy">
                <h2 className="big">Replay any run.</h2>
                <p>
                  Scrub through every LLM call and tool execution with running
                  totals and automatic pauses on flagged steps.
                </p>
              </div>
              <ReplayScrubberFragment />
            </div>
          </div>
        </section>

        {/* 6. Trust */}
        <section
          className="pad"
          data-scene="4.5"
          aria-labelledby="trust-heading"
        >
          <div className="container">
            <h2 className="big" id="trust-heading">
              What it protects. What it doesn&apos;t.
            </h2>
            <div className="trust-cols">
              <div className="trust-col">
                <h3>Protects</h3>
                <ul>
                  <li>Secrets masked before storage</li>
                  <li>Projects isolated from each other</li>
                  <li>Sensitive actions held for approval</li>
                  <li>Rate limits on the API</li>
                </ul>
              </div>
              <div className="trust-col doesnt">
                <h3>Doesn&apos;t</h3>
                <ul>
                  <li>Agents that bypass the SDK</li>
                  <li>
                    Anything if you choose fail-open and AgentAudit is down
                  </li>
                  <li>Rule-based detection can be evaded</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* 7. Roadmap */}
        <section
          className="pad"
          data-scene="4.8"
          aria-labelledby="roadmap-heading"
        >
          <div className="container">
            <h2 className="big" id="roadmap-heading">
              Today and next.
            </h2>
            <div className="roadmap-track">
              <div className="roadmap-col">
                <span className="roadmap-dot" aria-hidden="true" />
                <h3>Today</h3>
                <p>
                  Ingestion API, TypeScript SDK, detection engine, approval
                  gate, kill switch, AI investigator, replay.
                </p>
              </div>
              <div className="roadmap-col next">
                <span className="roadmap-dot" aria-hidden="true" />
                <h3>Next</h3>
                <p>
                  Python SDK, LangChain adapter, gateway-level enforcement, team
                  workspaces.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 8. Closing (Aurora) */}
        <section id="cta" data-scene="5.0" aria-labelledby="closing-heading">
          <div>
            <h2 id="closing-heading">Let them run. Stay in control.</h2>
            <ClosingActions isSignedIn={isSignedIn} />
            <a
              className="view-code"
              href="https://github.com/Subha1818/AgentAudit"
              target="_blank"
              rel="noopener noreferrer"
            >
              View the code
            </a>
          </div>
        </section>

        {/* 9. FAQ */}
        <section
          className="pad"
          id="faq"
          data-scene="5.5"
          aria-labelledby="faq-heading"
        >
          <div className="container">
            <h2 className="big" id="faq-heading">
              Questions.
            </h2>
            <FaqAccordion />
          </div>
        </section>
      </main>

      {/* 10. Footer (First light) */}
      <footer data-scene="6.0">
        <div className="footer-meta">
          <div>
            <span>Built by Team PARALLAX</span>
            {" · "}
            <span>Emerging Technology</span>
          </div>
          <div className="footer-links">
            <a
              href="https://github.com/Subha1818/AgentAudit"
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub
            </a>
            {isSignedIn ? (
              <Link href="/dashboard">Dashboard</Link>
            ) : (
              <form action={signInWithGoogle} style={{ display: "inline" }}>
                <button type="submit">Sign in</button>
              </form>
            )}
            <a href="#faq">Questions</a>
          </div>
        </div>
        <div
          className="footer-wordmark"
          data-text="AgentAudit"
          aria-hidden="true"
        >
          AgentAudit
        </div>
      </footer>
    </div>
  );
}
