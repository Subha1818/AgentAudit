import Link from "next/link";
import { auth } from "@/auth";
import { signInWithGoogle } from "@/lib/auth-actions";
import { Button } from "@/components/ui/button";
import { Shield, ArrowRight, Activity, Eye, Lock } from "lucide-react";

export default async function HomePage() {
  const session = await auth();
  const isSignedIn = !!session?.user;

  return (
    <div className="flex min-h-screen flex-col">
      {/* Header */}
      <header className="border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-700 bg-neutral-900">
              <Shield className="h-5 w-5 text-neutral-100" />
            </div>
            <span className="text-xl font-bold tracking-tight text-neutral-100">
              AgentAudit
            </span>
          </div>

          <nav className="flex items-center gap-3">
            {isSignedIn ? (
              <Link href="/dashboard">
                <Button
                  variant="outline"
                  className="border-neutral-700 bg-neutral-900 text-neutral-200 hover:bg-neutral-800"
                >
                  Dashboard
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
            ) : (
              <form action={signInWithGoogle}>
                <Button
                  type="submit"
                  variant="outline"
                  className="border-neutral-700 bg-neutral-900 text-neutral-200 hover:bg-neutral-800"
                >
                  Sign in
                </Button>
              </form>
            )}
          </nav>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="relative overflow-hidden pb-20 pt-24 md:pb-28 md:pt-32">
          <div className="container mx-auto max-w-4xl px-4 text-center sm:px-6">
            <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-neutral-800 bg-neutral-900/80 px-3.5 py-1.5 text-xs text-neutral-300 backdrop-blur">
              <span className="flex h-2 w-2 rounded-full bg-emerald-500" />
              <span>Observability &amp; Runtime Governance for Autonomous Agents</span>
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight sm:text-6xl md:text-7xl">
              <span className="text-neutral-100">Agent</span>
              <span className="text-neutral-400">Audit</span>
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-xl font-medium leading-8 text-neutral-300 sm:text-2xl">
              See what your AI agents do. Understand why. Stop them when they
              shouldn&apos;t.
            </p>

            <p className="mx-auto mt-4 max-w-xl text-base text-neutral-400">
              Real-time monitoring, trace forensics, human-in-the-loop
              approvals, and guardrails for mission-critical agent workflows.
            </p>

            <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
              {isSignedIn ? (
                <Button size="lg" className="h-11 px-6 font-semibold" asChild>
                  <Link href="/dashboard">
                    Open Dashboard
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              ) : (
                <form action={signInWithGoogle}>
                  <Button
                    type="submit"
                    size="lg"
                    className="h-11 px-6 font-semibold"
                  >
                    Sign in with Google
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </form>
              )}
            </div>
          </div>
        </section>

        {/* Feature Cards */}
        <section className="border-t border-neutral-900 bg-neutral-950/40 py-20">
          <div className="container mx-auto max-w-5xl px-4 sm:px-6">
            <div className="grid gap-6 md:grid-cols-3">
              <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-6">
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-neutral-800 text-neutral-200">
                  <Eye className="h-5 w-5" />
                </div>
                <h3 className="font-semibold text-neutral-100">
                  Full Execution Tracing
                </h3>
                <p className="mt-2 text-sm text-neutral-400">
                  Inspect every LLM call, prompt iteration, tool call, and state
                  transition with nanosecond precision.
                </p>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-6">
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-neutral-800 text-neutral-200">
                  <Activity className="h-5 w-5" />
                </div>
                <h3 className="font-semibold text-neutral-100">
                  Incident Detection
                </h3>
                <p className="mt-2 text-sm text-neutral-400">
                  Catch hallucinations, runaway loops, unexpected tool usage,
                  and policy violations instantly.
                </p>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-6">
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-neutral-800 text-neutral-200">
                  <Lock className="h-5 w-5" />
                </div>
                <h3 className="font-semibold text-neutral-100">
                  Human Approvals
                </h3>
                <p className="mt-2 text-sm text-neutral-400">
                  Enforce human-in-the-loop gates before destructive actions,
                  financial transactions, or code execution.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-neutral-900 py-8 text-center text-sm text-neutral-500">
        <p>&copy; {new Date().getFullYear()} AgentAudit. All rights reserved.</p>
      </footer>
    </div>
  );
}
