"use client";

import { useState } from "react";

const FAQ_ITEMS = [
  {
    q: "How do I connect an agent?",
    a: "Install @agentaudit/sdk, create an API key in Settings, and wrap your LLM calls with run.llm() and tool calls with run.tool(). It works with any model or framework.",
  },
  {
    q: "Will it slow my agent down?",
    a: "Telemetry events buffer in memory and flush asynchronously every second. Only run.tool() calls wait on the guard check, which finishes in milliseconds unless a human approval is required.",
  },
  {
    q: "What if AgentAudit is unreachable?",
    a: "The SDK defaults to fail-open so telemetry or network outages never break your agent. For strict environments, set failMode: \"closed\" to block guarded tools when the server is unreachable.",
  },
  {
    q: "Are my secrets stored?",
    a: "No. API keys, tokens, JWTs, private keys, and credentialed database URLs are redacted before events are written to Postgres, and strings over 10,000 characters are truncated.",
  },
  {
    q: "Can an agent bypass it?",
    a: "Yes, if an agent executes a tool or HTTP call directly without wrapping it in run.tool(). SDK-level interception covers instrumented calls; proxy-level enforcement is on the roadmap.",
  },
  {
    q: "Is the dashboard demo real?",
    a: "The buttons run labelled simulations through the same detection and approval code; the SDK path is real.",
  },
];

export function FaqAccordion() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="faq-list">
      {FAQ_ITEMS.map((item, idx) => {
        const isOpen = openIndex === idx;
        return (
          <div key={item.q} className="faq-item">
            <button
              type="button"
              aria-expanded={isOpen}
              className="faq-q"
              onClick={() => setOpenIndex(isOpen ? null : idx)}
            >
              <span>{item.q}</span>
              <span className="faq-plus" aria-hidden="true">
                {isOpen ? "−" : "+"}
              </span>
            </button>
            {isOpen && <p className="faq-a">{item.a}</p>}
          </div>
        );
      })}
    </div>
  );
}
