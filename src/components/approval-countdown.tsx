"use client";

import { useEffect, useState } from "react";

interface ApprovalCountdownProps {
  createdAt: string;
  expiresAt: string | null;
}

function formatDurationSeconds(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  if (mins === 0) return `${rem}s`;
  return `${mins}m ${rem}s`;
}

export function ApprovalCountdown({
  createdAt,
  expiresAt,
}: ApprovalCountdownProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const waitedSec = (now - new Date(createdAt).getTime()) / 1000;
  const remainingSec = expiresAt
    ? (new Date(expiresAt).getTime() - now) / 1000
    : null;

  return (
    <span className="font-mono text-xs tabular-nums text-muted-foreground">
      Waiting {formatDurationSeconds(waitedSec)}
      {remainingSec !== null && (
        <>
          {" "}
          &middot;{" "}
          {remainingSec > 0
            ? `expires in ${formatDurationSeconds(remainingSec)}`
            : "expired"}
        </>
      )}
    </span>
  );
}
