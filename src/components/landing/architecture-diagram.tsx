export function ArchitectureDiagram() {
  return (
    <div className="rounded-lg border border-[#1E2630] bg-[#0F141B] p-4 sm:p-8">
      <svg
        viewBox="0 0 920 270"
        className="h-auto w-full"
        role="img"
        aria-labelledby="arch-diagram-title arch-diagram-desc"
      >
        <title id="arch-diagram-title">AgentAudit Architecture Diagram</title>
        <desc id="arch-diagram-desc">
          Data flow from Agent plus SDK to Ingest API, Detection Engine, and
          Dashboard, with a control loop returning Approve, Deny, or Kill
          decisions back to the Agent and SDK.
        </desc>

        <defs>
          <marker
            id="arrow-forward"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#00E5A0" />
          </marker>
          <marker
            id="arrow-control"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#FFB020" />
          </marker>
        </defs>

        {/* Box 1: Agent + SDK */}
        <rect
          x="20"
          y="36"
          width="180"
          height="92"
          rx="8"
          fill="#11161D"
          stroke="#1E2630"
          strokeWidth="1.5"
        />
        <text
          x="110"
          y="74"
          textAnchor="middle"
          fill="#E6EDF3"
          fontSize="15"
          fontWeight="600"
          fontFamily="var(--font-jetbrains-mono), monospace"
        >
          Agent + SDK
        </text>
        <text
          x="110"
          y="98"
          textAnchor="middle"
          fill="#9BA7B4"
          fontSize="12"
          fontFamily="var(--font-inter), sans-serif"
        >
          run.llm() / run.tool()
        </text>

        {/* Arrow 1 -> 2 */}
        <line
          x1="200"
          y1="82"
          x2="252"
          y2="82"
          stroke="#00E5A0"
          strokeWidth="2"
          markerEnd="url(#arrow-forward)"
        />

        {/* Box 2: Ingest & Guard API */}
        <rect
          x="256"
          y="36"
          width="180"
          height="92"
          rx="8"
          fill="#11161D"
          stroke="#1E2630"
          strokeWidth="1.5"
        />
        <text
          x="346"
          y="74"
          textAnchor="middle"
          fill="#E6EDF3"
          fontSize="15"
          fontWeight="600"
          fontFamily="var(--font-jetbrains-mono), monospace"
        >
          Ingest API
        </text>
        <text
          x="346"
          y="98"
          textAnchor="middle"
          fill="#9BA7B4"
          fontSize="12"
          fontFamily="var(--font-inter), sans-serif"
        >
          Redact, rate-limit, store
        </text>

        {/* Arrow 2 -> 3 */}
        <line
          x1="436"
          y1="82"
          x2="488"
          y2="82"
          stroke="#00E5A0"
          strokeWidth="2"
          markerEnd="url(#arrow-forward)"
        />

        {/* Box 3: Detection Engine */}
        <rect
          x="492"
          y="36"
          width="180"
          height="92"
          rx="8"
          fill="#11161D"
          stroke="#1E2630"
          strokeWidth="1.5"
        />
        <text
          x="582"
          y="74"
          textAnchor="middle"
          fill="#E6EDF3"
          fontSize="15"
          fontWeight="600"
          fontFamily="var(--font-jetbrains-mono), monospace"
        >
          Detection Engine
        </text>
        <text
          x="582"
          y="98"
          textAnchor="middle"
          fill="#9BA7B4"
          fontSize="12"
          fontFamily="var(--font-inter), sans-serif"
        >
          Rules, risk score, incidents
        </text>

        {/* Arrow 3 -> 4 */}
        <line
          x1="672"
          y1="82"
          x2="724"
          y2="82"
          stroke="#00E5A0"
          strokeWidth="2"
          markerEnd="url(#arrow-forward)"
        />

        {/* Box 4: Dashboard */}
        <rect
          x="728"
          y="36"
          width="172"
          height="92"
          rx="8"
          fill="#11161D"
          stroke="#00E5A0"
          strokeWidth="1.5"
        />
        <text
          x="814"
          y="74"
          textAnchor="middle"
          fill="#E6EDF3"
          fontSize="15"
          fontWeight="600"
          fontFamily="var(--font-jetbrains-mono), monospace"
        >
          Dashboard
        </text>
        <text
          x="814"
          y="98"
          textAnchor="middle"
          fill="#9BA7B4"
          fontSize="12"
          fontFamily="var(--font-inter), sans-serif"
        >
          Traces, AI investigator, UI
        </text>

        {/* Feedback loop: Dashboard -> Agent + SDK */}
        <path
          d="M 814 128 L 814 210 L 110 210 L 110 134"
          fill="none"
          stroke="#FFB020"
          strokeWidth="2"
          strokeDasharray="6 4"
          markerEnd="url(#arrow-control)"
        />

        <rect
          x="325"
          y="194"
          width="270"
          height="32"
          rx="6"
          fill="#0B0F14"
          stroke="#FFB020"
          strokeWidth="1"
        />
        <text
          x="460"
          y="214"
          textAnchor="middle"
          fill="#FFB020"
          fontSize="12"
          fontWeight="600"
          fontFamily="var(--font-jetbrains-mono), monospace"
        >
          Approve / Deny / Kill switch
        </text>
      </svg>
    </div>
  );
}
