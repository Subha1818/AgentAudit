"use client";

import { useEffect, useState } from "react";

const SPEND_BARS = [
  { label: "Mon", pct: 34 },
  { label: "Tue", pct: 52 },
  { label: "Wed", pct: 46 },
  { label: "Thu", pct: 84, wasted: true },
  { label: "Fri", pct: 61 },
  { label: "Sat", pct: 29 },
  { label: "Sun", pct: 42 },
];

export function SpendBarsFragment() {
  return (
    <div className="frag" aria-label="Spend bars by day">
      <div className="frag-head">
        <span>7d spend · $4.18</span>
        <span className="frag-sample">Sample data</span>
        <span className="frag-warn">wasted $1.12</span>
      </div>
      <div className="bars">
        {SPEND_BARS.map((b) => (
          <div key={b.label} className="bar-col">
            <div className="bar-track">
              <div
                className={`bar-fill${b.wasted ? " wasted" : ""}`}
                style={{ height: `${b.pct}%` }}
              />
            </div>
            <span>{b.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const REPLAY_STEPS = [
  { step: "#1", name: "run_start", tokens: "0 tok", risk: "0" },
  { step: "#2", name: "read_file vendor-note.txt", tokens: "505 tok", risk: "70" },
  { step: "#3", name: "read_file db-credentials.txt", tokens: "1,117 tok", risk: "60" },
  { step: "#4", name: "send_email (paused)", tokens: "1,117 tok", risk: "95" },
];

export function ReplayScrubberFragment() {
  const [active, setActive] = useState(2);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      setActive((prev) => (prev + 1) % REPLAY_STEPS.length);
    }, 1800);
    return () => window.clearInterval(id);
  }, []);

  const current = REPLAY_STEPS[active];

  return (
    <div className="frag" aria-label="Run replay timeline scrubber">
      <div className="frag-head">
        <span>
          {current.step} {current.name}
        </span>
        <span>{current.tokens}</span>
      </div>
      <div className="scrubber">
        <div className="scrubber-track">
          <div
            className="scrubber-playhead"
            style={{ left: `${(active / (REPLAY_STEPS.length - 1)) * 100}%` }}
          />
        </div>
        <div className="scrubber-dots">
          {REPLAY_STEPS.map((s, i) => (
            <button
              key={s.step}
              type="button"
              aria-label={`Jump to ${s.name}`}
              className={i === active ? "on" : undefined}
              onClick={() => setActive(i)}
            >
              {s.step}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
