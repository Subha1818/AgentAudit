"use client";

import { useEffect, useRef, useState } from "react";

const CODE_TEXT = [
  'import { AgentAudit } from "@agentaudit/sdk";',
  'const audit = new AgentAudit({ apiKey, agentName: "support-bot" });',
  "const run = audit.startRun({ goal });",
  'await run.tool("send_email", args, () => sendEmail(args));',
  'await run.end("success");',
].join("\n");

export function ConnectTerminal() {
  const codeRef = useRef<HTMLPreElement | null>(null);
  const [go, setGo] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const el = codeRef.current;
    if (!el) return;

    const io = new IntersectionObserver(
      (entries, observer) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setGo(true);
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.3 }
    );

    io.observe(el);
    return () => io.disconnect();
  }, []);

  const handleCopy = () => {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(CODE_TEXT).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    });
  };

  return (
    <div className="term">
      <div className="bar">
        <i />
        <i />
        <i />
        <span>agent.ts</span>
        <button type="button" id="cp" onClick={handleCopy}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre id="code" ref={codeRef} className={go ? "go" : undefined}>
        <span style={{ ["--d" as string]: "0s" }}>
          <u>import</u> {`{ AgentAudit }`} <u>from</u> &quot;@agentaudit/sdk&quot;;
        </span>
        <span style={{ ["--d" as string]: ".25s" }}>
          const audit = new AgentAudit({`{ apiKey, agentName: "support-bot" }`});
        </span>
        <span style={{ ["--d" as string]: ".5s" }}>
          const run = audit.startRun({`{ goal }`});
        </span>
        <span style={{ ["--d" as string]: ".75s" }}>
          await run.<em>tool</em>(&quot;send_email&quot;, args, () =&gt; sendEmail(args));
        </span>
        <span style={{ ["--d" as string]: "1s" }}>
          await run.end(&quot;success&quot;);
        </span>
      </pre>
    </div>
  );
}
