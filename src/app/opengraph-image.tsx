import { ImageResponse } from "next/og";

export const alt =
  "AgentAudit — See what your AI agents do. Understand why. Stop them when they shouldn't.";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#0B0F14",
          color: "#E6EDF3",
          padding: "72px 80px",
          border: "1px solid #1E2630",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "8px",
              border: "1px solid #00E5A0",
              backgroundColor: "#0F171E",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#00E5A0",
              fontSize: "24px",
              fontWeight: 700,
            }}
          >
            &gt;_
          </div>
          <span
            style={{
              fontSize: "34px",
              fontWeight: 700,
              letterSpacing: "-0.02em",
            }}
          >
            AgentAudit
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: "52px",
              fontWeight: 700,
              lineHeight: 1.15,
              letterSpacing: "-0.03em",
              maxWidth: "960px",
            }}
          >
            <span>See what your AI agents do. Understand why.</span>
            <span style={{ color: "#00E5A0" }}>
              Stop them when they shouldn&apos;t.
            </span>
          </div>
          <div
            style={{
              fontSize: "26px",
              color: "#9BA7B4",
              maxWidth: "820px",
            }}
          >
            Observability, rule-based detection, and human approval gates for
            autonomous agents.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid #1E2630",
            paddingTop: "24px",
            fontSize: "20px",
            color: "#9BA7B4",
          }}
        >
          <span>@agentaudit/sdk • Live Traces • Approval Gate</span>
          <span style={{ color: "#00E5A0" }}>Built by Team PARALLAX</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
