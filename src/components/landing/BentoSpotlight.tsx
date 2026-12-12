"use client";

export function BentoSpotlight() {
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--x", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--y", `${e.clientY - r.top}px`);
  };

  return (
    <div className="bento">
      <div className="bx s4" onPointerMove={handlePointerMove}>
        <h3>Live traces</h3>
        <p>
          Every LLM call and tool call in order, with inputs, outputs, duration
          and status. Click any step to see what the agent saw.
        </p>
        <pre>{`llm_call   plan_task      505 tok\ntool_call  read_file      410 ms\ntool_call  send_email     paused`}</pre>
      </div>

      <div className="bx s2" onPointerMove={handlePointerMove}>
        <h3>Cost and tokens</h3>
        <p>
          Spend by run, agent and model, plus how much went to runs that failed.
        </p>
        <pre>▁▂▃▃▅▇▆▃▂▄▆█</pre>
      </div>

      <div className="bx s3" onPointerMove={handlePointerMove}>
        <h3>Detection engine</h3>
        <p>
          Rules for loops, repeated failures, budget overruns, secret access,
          prompt injection and exfiltration chains. Fast, predictable and easy
          to audit.
        </p>
      </div>

      <div className="bx s3" onPointerMove={handlePointerMove}>
        <h3>Approval gate and kill switch</h3>
        <p>
          Policies pause sensitive tools until a reviewer decides. One click
          stops a runaway run, and a hard cost limit does it automatically.
        </p>
      </div>

      <div className="bx s3" onPointerMove={handlePointerMove}>
        <h3>AI investigator</h3>
        <p>
          Plain-English root cause for every incident. The outcome strip comes
          from recorded facts, so the model cannot claim data leaked when it
          did not.
        </p>
      </div>

      <div className="bx s3" onPointerMove={handlePointerMove}>
        <h3>Run replay</h3>
        <p>
          Step through a run event by event, with running totals and a pause on
          every flagged step.
        </p>
      </div>
    </div>
  );
}
