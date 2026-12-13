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

  useEffect(() => {
    const onScroll = () => {
      setSqueezed(window.scrollY >= 24);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <nav aria-label="Main" className={squeezed ? "squeezed" : undefined}>
      <b className="nav-wordmark">AgentAudit</b>
      <div className="nav-links">
        <a href="#story">How it works</a>
        <a href="#faq">Questions</a>
      </div>
      {isSignedIn ? (
        <Link className="btn nav-btn" href="/dashboard">
          Open dashboard
        </Link>
      ) : (
        <form action={signInAction} style={{ display: "inline" }}>
          <button type="submit" className="btn nav-btn">
            Sign in with Google
          </button>
        </form>
      )}
    </nav>
  );
}
