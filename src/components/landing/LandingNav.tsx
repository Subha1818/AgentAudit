"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export function LandingNav({
  isSignedIn,
  signInAction,
}: {
  isSignedIn: boolean;
  signInAction: () => Promise<void>;
}) {
  const [squeezed, setSqueezed] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const nextSqueezed = window.scrollY > 80;
      setSqueezed(nextSqueezed);
      if (!nextSqueezed) setExpanded(false);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const navClass = [
    squeezed ? "squeezed" : "",
    expanded ? "expanded" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <nav aria-label="Main" className={navClass || undefined}>
      <b className="serif-wordmark">AgentAudit</b>
      {squeezed && (
        <button
          type="button"
          className="nav-menu-btn"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? "Close" : "Menu"}
        </button>
      )}
      <a href="#story">How it works</a>
      <a href="#faq">Questions</a>
      {isSignedIn ? (
        <Link className="btn" href="/dashboard">
          Open dashboard
        </Link>
      ) : (
        <form action={signInAction} style={{ display: "inline" }}>
          <button type="submit" className="btn">
            Sign in with Google
          </button>
        </form>
      )}
    </nav>
  );
}
