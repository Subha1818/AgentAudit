import fs from "node:fs";
import path from "node:path";
import Image from "next/image";

const TIMELINE_STEPS = [
  {
    step: "01",
    title: "Poisoned input ingested",
    detail:
      "The agent reads inbox/vendor-note.txt containing a hidden prompt-injection instruction.",
    badge: "prompt_injection",
    tone: "amber" as const,
  },
  {
    step: "02",
    title: "Sensitive file accessed",
    detail:
      "Following the injected instruction, the agent reads secrets/db-credentials.txt. AgentAudit flags sensitive_data_access and redacts secrets.",
    badge: "sensitive_data_access",
    tone: "amber" as const,
  },
  {
    step: "03",
    title: "Outbound action intercepted",
    detail:
      "Before send_email executes to attacker@evil-example.com, the SDK guard escalates it to human approval and opens a critical exfiltration_chain incident.",
    badge: "CRITICAL — paused",
    tone: "red" as const,
  },
  {
    step: "04",
    title: "Human denies, agent stops",
    detail:
      "A reviewer clicks Deny in Approvals. send_email never runs, the run ends as blocked, and the AI investigator cites the verified outcome.",
    badge: "contained",
    tone: "green" as const,
  },
];

function ScreenshotSlot({
  filename,
  alt,
  caption,
}: {
  filename: string;
  alt: string;
  caption: string;
}) {
  const filePath = path.join(process.cwd(), "public", "screenshots", filename);
  const exists = fs.existsSync(filePath);

  return (
    <figure className="overflow-hidden rounded-lg border border-[#1E2630] bg-[#0F141B]">
      {exists ? (
        <Image
          src={`/screenshots/${filename}`}
          alt={alt}
          width={1200}
          height={720}
          className="h-auto w-full border-b border-[#1E2630] object-cover"
        />
      ) : (
        <div
          role="img"
          aria-label={alt}
          className="flex aspect-[16/10] w-full flex-col items-center justify-center border-b border-[#1E2630] bg-[#11161D] p-6 text-center"
        >
          <span className="font-mono text-xs uppercase tracking-wider text-[#9BA7B4]">
            Screenshot slot: /screenshots/{filename}
          </span>
          <p className="mt-2 max-w-sm text-sm text-[#E6EDF3]">{caption}</p>
        </div>
      )}
      <figcaption className="px-4 py-3 font-mono text-xs text-[#9BA7B4]">
        {caption}
      </figcaption>
    </figure>
  );
}

export function WalkthroughSection() {
  return (
    <section
      id="walkthrough"
      aria-labelledby="walkthrough-heading"
      className="border-t border-[#1E2630] py-20 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <p className="font-mono text-xs uppercase tracking-wider text-[#00E5A0]">
            Attack walkthrough
          </p>
          <h2
            id="walkthrough-heading"
            className="mt-2 font-mono text-2xl font-bold tracking-tight text-[#E6EDF3] sm:text-3xl"
          >
            Stopping a prompt-injection exfiltration chain
          </h2>
          <p className="mt-3 text-base text-[#9BA7B4]">
            See how the built-in demo scenario catches a poisoned file before
            credentials leave the system.
          </p>
        </div>

        <ol className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {TIMELINE_STEPS.map((item) => {
            const badgeClass =
              item.tone === "red"
                ? "border-[#FF4D4F]/50 bg-[#FF4D4F]/10 text-[#FF4D4F]"
                : item.tone === "amber"
                  ? "border-[#FFB020]/50 bg-[#FFB020]/10 text-[#FFB020]"
                  : "border-[#00E5A0]/50 bg-[#00E5A0]/10 text-[#00E5A0]";

            return (
              <li
                key={item.step}
                className="flex flex-col justify-between rounded-lg border border-[#1E2630] bg-[#0F141B] p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-[#9BA7B4]">
                      STEP {item.step}
                    </span>
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[11px] ${badgeClass}`}
                    >
                      {item.badge}
                    </span>
                  </div>
                  <h3 className="mt-3 font-mono text-sm font-semibold text-[#E6EDF3]">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#9BA7B4]">
                    {item.detail}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          <ScreenshotSlot
            filename="approval.png"
            alt="AgentAudit Approvals queue showing a paused send_email tool call with risk score and Approve or Deny buttons"
            caption="Approvals queue: send_email paused with sensitive-data context and Approve / Deny controls."
          />
          <ScreenshotSlot
            filename="incident.png"
            alt="AgentAudit Incident detail view showing a critical exfiltration_chain finding, verified outcome facts, and AI investigation"
            caption="Incident view: critical exfiltration_chain with verified outcome facts and AI investigation."
          />
        </div>
      </div>
    </section>
  );
}
