"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyCodeButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? "SDK snippet copied" : "Copy SDK snippet"}
      className="inline-flex items-center gap-1.5 rounded border border-[#1E2630] bg-[#0B0F14] px-2.5 py-1 font-mono text-xs text-[#E6EDF3] transition-colors hover:border-[#00E5A0] hover:text-[#00E5A0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5A0] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0F14]"
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-[#00E5A0]" aria-hidden="true" />
          <span>Copied</span>
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Copy</span>
        </>
      )}
    </button>
  );
}
