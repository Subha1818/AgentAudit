"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

interface AutoRefreshProps {
  intervalMs?: number;
}

export function AutoRefresh({ intervalMs = 15000 }: AutoRefreshProps) {
  const router = useRouter();
  const [isVisible, setIsVisible] = useState(true);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const updateVisibility = () => {
      setIsVisible(document.visibilityState !== "hidden");
    };

    updateVisibility();
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, []);

  useEffect(() => {
    if (!isVisible) return;

    const id = setInterval(() => {
      startTransition(() => {
        router.refresh();
      });
    }, intervalMs);

    return () => clearInterval(id);
  }, [intervalMs, isVisible, router]);

  return (
    <div
      className="inline-flex items-center gap-2 rounded-full border border-neutral-800 bg-neutral-900/70 px-2.5 py-1 text-xs text-neutral-300"
      title={
        isVisible
          ? `Refreshing every ${Math.round(intervalMs / 1000)}s`
          : "Paused while tab is hidden"
      }
    >
      <span
        className={`h-2 w-2 rounded-full ${
          isPending
            ? "animate-ping bg-sky-400"
            : isVisible
              ? "animate-pulse bg-emerald-500"
              : "bg-neutral-500"
        }`}
      />
      <span>{isVisible ? "Live" : "Paused"}</span>
    </div>
  );
}
