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
      setSqueezed(window.scrollY > 48);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <nav aria-label="Main" className={squeezed ? "squeezed" : undefined}>
      <b className="serif-wordmark">AgentAudit</b>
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
