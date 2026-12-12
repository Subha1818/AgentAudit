import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Bot,
  Coins,
  Play,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { auth } from "@/auth";
import { signInWithGoogle } from "@/lib/auth-actions";
import { TerminalPreview } from "@/components/landing/terminal-preview";
import { CopyCodeButton } from "@/components/landing/copy-code-button";
import { WalkthroughSection } from "@/components/landing/walkthrough-section";
import { ArchitectureDiagram } from "@/components/landing/architecture-diagram";

const SDK_SNIPPET = `import { AgentAudit, RunKilledError, ToolBlockedError } from "@agentaudit/sdk";

const audit = new AgentAudit({
  apiKey: process.env.AGENTAUDIT_API_KEY!,
  agentName: "research-agent",
});

const run = audit.startRun({ goal: "Summarize Q3 metrics" });
try {
  await run.llm({ name: "plan", model: "gpt-4o-mini", tokensIn: 120, tokensOut: 35, durationMs: 310 });
  const data = await run.tool("search_web", { query: "Q3 metrics" }, async (inp) => ({ results: [inp.query] }));
  await run.end("success");
} catch (err) {
  if (err instanceof RunKilledError) console.log("Stopped from AgentAudit dashboard");
  else if (err instanceof ToolBlockedError) await run.end("blocked");
  else await run.end("failed", { error: err });
}`;

const PROBLEM_CARDS = [
  {
    title: "Wrong actions",
    description:
      "Agents can send emails, delete records, or call production APIs before a human notices.",
  },
  {
    title: "Runaway loops and costs",
    description:
      "A failing tool or stuck retry loop can burn through LLM tokens and budgets in minutes.",
  },
  {
    title: "Unauthorized data access",
    description:
      "Agents with broad filesystem or database tools can read credentials and sensitive files.",
  },
  {
    title: "Prompt injection",
    description:
      "Untrusted text inside emails, files, or web pages can hijack an agent's next tool call.",
  },
];

const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    title: "Instrument",
    description:
      "Wrap LLM and tool calls with @agentaudit/sdk. Every event is buffered, redacted, and streamed over HTTP.",
  },
  {
    step: "02",
    title: "Detect",
    description:
      "Rule-based detectors score every step for loops, repeated failures, sensitive paths, prompt injections, and exfiltration chains.",
  },
  {
    step: "03",
    title: "Control",
    description:
      "Enforce allow, require_approval, or block policies before a tool runs, or trigger the kill switch mid-run.",
  },
];

const FEATURES = [
  {
    icon: Activity,
    title: "Live traces",
    description:
      "Inspect every run_start, llm_call, tool_call, and error event in real time with automatic secret redaction.",
  },
  {
    icon: Coins,
    title: "Cost and token tracking",
    description:
      "Server-calculated USD spend per model and agent, wasted-spend breakdown, and optional hard cost kill limits.",
  },
  {
    icon: ShieldAlert,
    title: "Rule-based detection",
    description:
      "Pure deterministic rules flag loops, repeated failures, cost spikes, prompt injections, and exfiltration chains.",
  },
  {
    icon: ShieldCheck,
    title: "Approval gate and kill switch",
    description:
      "Pause sensitive or context-escalated tool calls for human Approve/Deny, or stop a running agent immediately.",
  },
  {
    icon: Bot,
    title: "AI investigator with verified outcome facts",
    description:
      "Generates root-cause analysis anchored to system-verified outcome facts so blocked calls are never misreported.",
  },
  {
    icon: Play,
    title: "Run replay",
    description:
      "Step through a run's timeline with cumulative tokens, cost, elapsed time, and automatic pauses on flagged steps.",
  },
];

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5A0] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0F14]";

export default async function HomePage() {
  const session = await auth();
  const isSignedIn = !!session?.user;

  return (
    <div className="min-h-screen bg-[#0B0F14] text-[#E6EDF3]">
      <a
        href="#main-content"
        className={`sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-[#00E5A0] focus:px-4 focus:py-2 focus:font-mono focus:text-sm focus:font-semibold focus:text-[#0B0F14] ${FOCUS_RING}`}
      >
        Skip to main content
      </a>

      {/* 1. Nav */}
      <header className="border-b border-[#1E2630] bg-[#0B0F14]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href="/"
            className={`inline-flex items-center gap-2.5 rounded font-mono text-base font-bold tracking-tight text-[#E6EDF3] ${FOCUS_RING}`}
          >
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded border border-[#00E5A0] bg-[#0F171E] text-xs text-[#00E5A0]"
            >
              &gt;_
            </span>
            <span>AgentAudit</span>
          </Link>

          <nav
            aria-label="Primary"
            className="flex items-center gap-6 text-sm text-[#9BA7B4]"
          >
            <a
              href="#how-it-works"
              className={`hidden rounded transition-colors hover:text-[#E6EDF3] sm:inline-block ${FOCUS_RING}`}
            >
              How it works
            </a>
            <a
              href="#features"
              className={`hidden rounded transition-colors hover:text-[#E6EDF3] sm:inline-block ${FOCUS_RING}`}
            >
              Features
            </a>
            <a
              href="#security"
              className={`hidden rounded transition-colors hover:text-[#E6EDF3] sm:inline-block ${FOCUS_RING}`}
            >
              Security
            </a>

            {isSignedIn ? (
              <Link
                href="/dashboard"
                className={`inline-flex items-center gap-1.5 rounded border border-[#00E5A0] bg-[#00E5A0] px-3.5 py-1.5 font-mono text-xs font-semibold text-[#0B0F14] transition-colors hover:bg-[#00CC8E] ${FOCUS_RING}`}
              >
                Open dashboard
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <form action={signInWithGoogle}>
                <button
                  type="submit"
                  className={`inline-flex items-center gap-1.5 rounded border border-[#1E2630] bg-[#11161D] px-3.5 py-1.5 font-mono text-xs font-semibold text-[#E6EDF3] transition-colors hover:border-[#00E5A0] hover:text-[#00E5A0] ${FOCUS_RING}`}
                >
                  Sign in with Google
                </button>
              </form>
            )}
          </nav>
        </div>
      </header>

      <main id="main-content">
        {/* 2. Hero */}
        <section aria-labelledby="hero-heading" className="py-16 sm:py-24">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded border border-[#1E2630] bg-[#11161D] px-3 py-1 font-mono text-xs text-[#9BA7B4]">
                <Terminal className="h-3.5 w-3.5 text-[#00E5A0]" aria-hidden="true" />
                <span>@agentaudit/sdk • runtime governance</span>
              </div>

              <h1
                id="hero-heading"
                className="mt-6 font-mono text-3xl font-bold leading-tight tracking-tight text-[#E6EDF3] sm:text-4xl lg:text-[42px]"
              >
                See what your AI agents do. Understand why.{" "}
                <span className="text-[#00E5A0]">
                  Stop them when they shouldn&apos;t.
                </span>
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-[#9BA7B4] sm:text-lg">
                Observability, security and human approval for AI agents. Works
                with any framework.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                {isSignedIn ? (
                  <Link
                    href="/dashboard"
                    className={`inline-flex items-center gap-2 rounded bg-[#00E5A0] px-5 py-2.5 font-mono text-sm font-semibold text-[#0B0F14] transition-colors hover:bg-[#00CC8E] ${FOCUS_RING}`}
                  >
                    Open dashboard
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : (
                  <form action={signInWithGoogle}>
                    <button
                      type="submit"
                      className={`inline-flex items-center gap-2 rounded bg-[#00E5A0] px-5 py-2.5 font-mono text-sm font-semibold text-[#0B0F14] transition-colors hover:bg-[#00CC8E] ${FOCUS_RING}`}
                    >
                      Sign in with Google
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </form>
                )}

                <a
                  href="#how-it-works"
                  className={`inline-flex items-center rounded border border-[#1E2630] bg-[#11161D] px-5 py-2.5 font-mono text-sm font-medium text-[#E6EDF3] transition-colors hover:border-[#9BA7B4] ${FOCUS_RING}`}
                >
                  How it works
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <TerminalPreview />
            </div>
          </div>
        </section>

        {/* 3. Problem */}
        <section
          aria-labelledby="problem-heading"
          className="border-t border-[#1E2630] py-20 sm:py-24"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="font-mono text-xs uppercase tracking-wider text-[#FFB020]">
                The problem
              </p>
              <h2
                id="problem-heading"
                className="mt-2 font-mono text-2xl font-bold tracking-tight text-[#E6EDF3] sm:text-3xl"
              >
                Autonomous tools fail in ways logs alone don&apos;t stop
              </h2>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {PROBLEM_CARDS.map((card) => (
                <div
                  key={card.title}
                  className="rounded-lg border border-[#1E2630] bg-[#0F141B] p-5"
                >
                  <h3 className="font-mono text-sm font-semibold text-[#E6EDF3]">
                    {card.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#9BA7B4]">
                    {card.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4. How it works */}
        <section
          id="how-it-works"
          aria-labelledby="how-it-works-heading"
          className="border-t border-[#1E2630] py-20 sm:py-24"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="font-mono text-xs uppercase tracking-wider text-[#00E5A0]">
                How it works
              </p>
              <h2
                id="how-it-works-heading"
                className="mt-2 font-mono text-2xl font-bold tracking-tight text-[#E6EDF3] sm:text-3xl"
              >
                Drop in the SDK, keep your agent loop
              </h2>
            </div>

            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {HOW_IT_WORKS_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="rounded-lg border border-[#1E2630] bg-[#0F141B] p-6"
                >
                  <span className="font-mono text-xs text-[#00E5A0]">
                    {item.step}
                  </span>
                  <h3 className="mt-2 font-mono text-base font-semibold text-[#E6EDF3]">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#9BA7B4]">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-8 overflow-hidden rounded-lg border border-[#1E2630] bg-[#0F141B]">
              <div className="flex items-center justify-between border-b border-[#1E2630] bg-[#11161D] px-4 py-2.5">
                <span className="font-mono text-xs text-[#9BA7B4]">
                  @agentaudit/sdk — quickstart.ts
                </span>
                <CopyCodeButton code={SDK_SNIPPET} />
              </div>
              <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-[#E6EDF3] sm:p-5 sm:text-[13px]">
                <code>{SDK_SNIPPET}</code>
              </pre>
            </div>
          </div>
        </section>

        {/* 5. Features grid */}
        <section
          id="features"
          aria-labelledby="features-heading"
          className="border-t border-[#1E2630] py-20 sm:py-24"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="font-mono text-xs uppercase tracking-wider text-[#00E5A0]">
                Features
              </p>
              <h2
                id="features-heading"
                className="mt-2 font-mono text-2xl font-bold tracking-tight text-[#E6EDF3] sm:text-3xl"
              >
                Built for inspecting and governing real tool calls
              </h2>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <div
                    key={feature.title}
                    className="rounded-lg border border-[#1E2630] bg-[#0F141B] p-6"
                  >
                    <Icon
                      className="h-5 w-5 text-[#00E5A0]"
                      aria-hidden="true"
                    />
                    <h3 className="mt-4 font-mono text-sm font-semibold text-[#E6EDF3]">
                      {feature.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#9BA7B4]">
                      {feature.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 6. Attack walkthrough */}
        <WalkthroughSection />

        {/* 7. Architecture */}
        <section
          id="architecture"
          aria-labelledby="architecture-heading"
          className="border-t border-[#1E2630] py-20 sm:py-24"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="font-mono text-xs uppercase tracking-wider text-[#00E5A0]">
                Architecture
              </p>
              <h2
                id="architecture-heading"
                className="mt-2 font-mono text-2xl font-bold tracking-tight text-[#E6EDF3] sm:text-3xl"
              >
                Telemetry in, enforcement decisions back
              </h2>
            </div>

            <div className="mt-10">
              <ArchitectureDiagram />
            </div>
          </div>
        </section>

        {/* 8. Honest limits strip */}
        <section
          id="security"
          aria-labelledby="limits-heading"
          className="border-t border-[#1E2630] py-14"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-col justify-between gap-4 rounded-lg border border-[#1E2630] bg-[#0F141B] p-6 sm:flex-row sm:items-center">
              <div>
                <h2
                  id="limits-heading"
                  className="font-mono text-xs uppercase tracking-wider text-[#FFB020]"
                >
                  Honest boundary
                </h2>
                <p className="mt-1.5 text-sm text-[#E6EDF3] sm:text-base">
                  AgentAudit intercepts agents that use its SDK. Proxy-level
                  enforcement is on the roadmap.
                </p>
              </div>
              <a
                href="https://github.com/Subha1818/AgentAudit/blob/main/SECURITY.md"
                target="_blank"
                rel="noopener noreferrer"
                className={`shrink-0 rounded border border-[#1E2630] bg-[#11161D] px-4 py-2 font-mono text-xs text-[#E6EDF3] transition-colors hover:border-[#00E5A0] hover:text-[#00E5A0] ${FOCUS_RING}`}
              >
                Read SECURITY.md
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* 9. Footer */}
      <footer className="border-t border-[#1E2630] py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 text-sm text-[#9BA7B4] sm:flex-row sm:items-center sm:px-6">
          <p className="font-mono text-xs text-[#E6EDF3]">
            Built by Team PARALLAX
          </p>
          <div className="flex items-center gap-6 font-mono text-xs">
            <a
              href="https://github.com/Subha1818/AgentAudit"
              target="_blank"
              rel="noopener noreferrer"
              className={`rounded transition-colors hover:text-[#00E5A0] ${FOCUS_RING}`}
            >
              GitHub
            </a>
            <a
              href="https://github.com/Subha1818/AgentAudit/blob/main/SECURITY.md"
              target="_blank"
              rel="noopener noreferrer"
              className={`rounded transition-colors hover:text-[#00E5A0] ${FOCUS_RING}`}
            >
              SECURITY.md
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
