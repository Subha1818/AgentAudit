"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  clampPlaybackDelayMs,
  computeRunningTotalsAtStep,
  extractEventApprovalInfo,
  extractEventReason,
  getWindowedIndices,
  isEventBlockedOrDenied,
  isEventFailed,
  isEventFlagged,
  type ReplayEventInput,
} from "@/lib/replay";

export interface ReplayIncidentMarker {
  id: string;
  title: string;
  severity: string;
  evidence: string[];
}

interface ReplayViewerProps {
  events: ReplayEventInput[];
  incidents: ReplayIncidentMarker[];
}

const DOT_TYPE_COLORS: Record<string, string> = {
  run_start: "bg-neutral-400",
  run_end: "bg-emerald-400",
  llm_call: "bg-sky-400",
  tool_call: "bg-amber-400",
  error: "bg-red-500",
  approval_request: "bg-amber-300",
};

const EVENT_TYPE_STYLES: Record<string, string> = {
  run_start: "border-neutral-700 bg-neutral-900 text-neutral-300",
  run_end: "border-emerald-800/70 bg-emerald-950/50 text-emerald-300",
  llm_call: "border-sky-800/70 bg-sky-950/50 text-sky-300",
  tool_call: "border-amber-800/70 bg-amber-950/50 text-amber-300",
  error: "border-red-800/70 bg-red-950/50 text-red-300",
  approval_request: "border-neutral-700 bg-neutral-900 text-neutral-200",
};

const SEVERITY_BADGE: Record<string, string> = {
  low: "border-neutral-700 bg-neutral-900 text-neutral-300",
  medium: "border-amber-800/70 bg-amber-950/60 text-amber-300",
  high: "border-orange-800/70 bg-orange-950/60 text-orange-300",
  critical: "border-red-800/70 bg-red-950/60 text-red-300",
};

function formatDurationMs(ms: number | null): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function formatCost(cost: string | number | null): string {
  const value = Number(cost ?? 0);
  if (!Number.isFinite(value) || value === 0) return "$0.0000";
  if (value < 0.0001) return "<$0.0001";
  return `$${value.toFixed(6)}`;
}

export function ReplayViewer({ events, incidents }: ReplayViewerProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [flaggedBanner, setFlaggedBanner] = useState(false);

  const safeIndex = Math.min(currentIndex, Math.max(0, events.length - 1));
  const currentEvent = events[safeIndex] ?? null;

  // Map eventId -> incidents referencing it
  const incidentsByEventId = useMemo(() => {
    const map = new Map<string, ReplayIncidentMarker[]>();
    for (const inc of incidents) {
      for (const eid of inc.evidence) {
        const list = map.get(eid) ?? [];
        list.push(inc);
        map.set(eid, list);
      }
    }
    return map;
  }, [incidents]);

  // Playback timer
  useEffect(() => {
    if (!isPlaying || events.length === 0) return;
    if (safeIndex >= events.length - 1) {
      setIsPlaying(false);
      return;
    }

    const nextIdx = safeIndex + 1;
    const delayMs = clampPlaybackDelayMs(
      events[safeIndex].createdAt,
      events[nextIdx].createdAt,
      speed
    );

    const timer = setTimeout(() => {
      setCurrentIndex(nextIdx);
      if (isEventFlagged(events[nextIdx])) {
        setIsPlaying(false);
        setFlaggedBanner(true);
      } else {
        setFlaggedBanner(false);
      }
    }, delayMs);

    return () => clearTimeout(timer);
  }, [isPlaying, safeIndex, events, speed]);

  // Keyboard shortcuts: Left/Right to step, Space to play/pause
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        // Allow range slider arrow keys natively unless Space
        if (e.code !== "Space") return;
      }
      if (events.length === 0) return;

      if (e.code === "ArrowLeft") {
        e.preventDefault();
        setIsPlaying(false);
        setFlaggedBanner(false);
        setCurrentIndex((i) => Math.max(0, i - 1));
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        setIsPlaying(false);
        setFlaggedBanner(false);
        setCurrentIndex((i) => Math.min(events.length - 1, i + 1));
      } else if (e.code === "Space") {
        e.preventDefault();
        setFlaggedBanner(false);
        setIsPlaying((playing) => {
          if (!playing && safeIndex >= events.length - 1) {
            setCurrentIndex(0);
          }
          return !playing;
        });
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [events.length, safeIndex]);

  if (events.length === 0 || !currentEvent) {
    return (
      <div className="rounded-xl border border-border bg-card p-10 text-center text-xs text-muted-foreground">
        No events recorded for this run yet.
      </div>
    );
  }

  const windowed = getWindowedIndices(events.length, safeIndex, 60);
  const totals = computeRunningTotalsAtStep(events, safeIndex);
  const approvalInfo = extractEventApprovalInfo(currentEvent);
  const isBlocked = isEventBlockedOrDenied(currentEvent);
  const isFailed = isEventFailed(currentEvent);
  const eventReason = extractEventReason(currentEvent);
  const matchingIncidents = incidentsByEventId.get(currentEvent.id) ?? [];

  const stepStatus = isBlocked
    ? approvalInfo?.decision === "denied"
      ? "denied"
      : "blocked"
    : isFailed
      ? "failed"
      : "success";

  const handleSelectStep = (idx: number) => {
    setIsPlaying(false);
    setFlaggedBanner(false);
    setCurrentIndex(idx);
  };

  const handleTogglePlay = () => {
    setFlaggedBanner(false);
    if (!isPlaying && safeIndex >= events.length - 1) {
      setCurrentIndex(0);
    }
    setIsPlaying((p) => !p);
  };

  return (
    <div className="space-y-4">
      {/* Timeline & Controls */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={safeIndex === 0}
              onClick={() => handleSelectStep(Math.max(0, safeIndex - 1))}
              aria-label="Previous step"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={handleTogglePlay}
              className="min-w-24"
            >
              {isPlaying ? (
                <>
                  <Pause className="mr-1.5 h-3.5 w-3.5" /> Pause
                </>
              ) : (
                <>
                  <Play className="mr-1.5 h-3.5 w-3.5" /> Play
                </>
              )}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={safeIndex >= events.length - 1}
              onClick={() =>
                handleSelectStep(Math.min(events.length - 1, safeIndex + 1))
              }
              aria-label="Next step"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>

            <span className="ml-2 font-mono text-xs tabular-nums text-muted-foreground">
              Step {safeIndex + 1} / {events.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Speed:</span>
            {([1, 2, 4] as const).map((s) => (
              <Button
                key={s}
                type="button"
                size="sm"
                variant={speed === s ? "default" : "outline"}
                onClick={() => setSpeed(s)}
                className="h-7 px-2.5 font-mono text-xs"
              >
                {s}x
              </Button>
            ))}
          </div>
        </div>

        {/* Horizontal Timeline Dots (windowed for 1000+ events) */}
        <div className="space-y-2">
          {events.length > 60 && (
            <div className="text-[11px] font-mono text-muted-foreground">
              Showing steps #{windowed.start + 1}–#{windowed.end + 1} of{" "}
              {events.length}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 py-1">
            {windowed.indices.map((idx) => {
              const evt = events[idx];
              const active = idx === safeIndex;
              const blocked = isEventBlockedOrDenied(evt);
              const approval = extractEventApprovalInfo(evt);
              const dotColor =
                DOT_TYPE_COLORS[evt.type] ?? "bg-neutral-400";
              const ringClass =
                evt.riskScore > 0
                  ? "ring-2 ring-red-500 ring-offset-2 ring-offset-neutral-950"
                  : approval
                    ? "ring-2 ring-amber-400 ring-offset-2 ring-offset-neutral-950"
                    : "";

              return (
                <button
                  key={evt.id}
                  type="button"
                  onClick={() => handleSelectStep(idx)}
                  title={`#${idx + 1} ${evt.name} (${formatDurationMs(evt.durationMs)})`}
                  className={`relative flex h-5 w-5 items-center justify-center rounded-full transition-transform ${
                    active ? "scale-125 outline outline-2 outline-white" : "hover:scale-110"
                  } ${ringClass}`}
                  aria-label={`Step ${idx + 1}: ${evt.name}`}
                >
                  {blocked ? (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-neutral-700 text-neutral-200">
                      <X className="h-3 w-3" />
                    </span>
                  ) : (
                    <span className={`h-3 w-3 rounded-full ${dotColor}`} />
                  )}
                </button>
              );
            })}
          </div>

          <input
            type="range"
            min={0}
            max={events.length - 1}
            value={safeIndex}
            onChange={(e) => handleSelectStep(Number(e.target.value))}
            className="w-full accent-sky-400"
            aria-label="Scrub run timeline"
          />
          <p className="text-[11px] text-muted-foreground">
            Shortcuts: <kbd className="rounded bg-neutral-900 px-1">←</kbd> /{" "}
            <kbd className="rounded bg-neutral-900 px-1">→</kbd> to step,{" "}
            <kbd className="rounded bg-neutral-900 px-1">Space</kbd> to
            play/pause
          </p>
        </div>
      </div>

      {/* Flagged Step Banner */}
      {flaggedBanner && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-800/70 bg-amber-950/40 px-4 py-2.5 text-xs font-medium text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>Paused: this step was flagged</span>
        </div>
      )}

      {/* Main Panel + Side Panel */}
      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        {/* Main Step Inspector */}
        <div className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-muted-foreground">
                #{safeIndex + 1}
              </span>
              <span
                className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${
                  EVENT_TYPE_STYLES[currentEvent.type] ??
                  "border-neutral-800 bg-neutral-900 text-neutral-300"
                }`}
              >
                {currentEvent.type}
              </span>
              <h3 className="text-base font-semibold text-foreground">
                {currentEvent.name}
              </h3>
              {currentEvent.model && (
                <span className="rounded bg-neutral-900 px-2 py-0.5 font-mono text-[11px] text-neutral-400">
                  {currentEvent.model}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
              <span className="rounded border border-neutral-800 bg-neutral-900 px-2 py-0.5 capitalize text-neutral-300">
                {stepStatus}
              </span>
              <span className="text-muted-foreground">
                {formatDurationMs(currentEvent.durationMs)}
              </span>
            </div>
          </div>

          {/* Risk & Reason */}
          {(currentEvent.riskScore > 0 || eventReason) && (
            <div className="rounded-lg border border-red-900/60 bg-red-950/20 px-3.5 py-2.5 text-xs space-y-1">
              {currentEvent.riskScore > 0 && (
                <div className="font-mono font-semibold text-red-300">
                  Risk Score: {currentEvent.riskScore}
                </div>
              )}
              {eventReason && (
                <div className="text-red-200/90">{eventReason}</div>
              )}
            </div>
          )}

          {/* Approval Info */}
          {approvalInfo && (
            <div className="rounded-lg border border-amber-800/60 bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-200 space-y-1">
              <div className="font-semibold">
                Approval Decision:{" "}
                <span className="uppercase">
                  {approvalInfo.decision ?? approvalInfo.status ?? "pending"}
                </span>
              </div>
              {approvalInfo.waitedMs !== undefined && (
                <div className="font-mono text-amber-300/80">
                  Waited: {formatDurationMs(approvalInfo.waitedMs)}
                </div>
              )}
            </div>
          )}

          {/* Incident Markers */}
          {matchingIncidents.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Incidents Referencing This Step
              </div>
              <div className="space-y-1.5">
                {matchingIncidents.map((inc) => (
                  <Link
                    key={inc.id}
                    href={`/dashboard/incidents/${inc.id}`}
                    className="flex items-center gap-2 rounded-lg border border-neutral-800 bg-neutral-950/70 px-3 py-2 text-xs transition-colors hover:border-neutral-700"
                  >
                    <span
                      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                        SEVERITY_BADGE[inc.severity] ?? SEVERITY_BADGE.low
                      }`}
                    >
                      {inc.severity}
                    </span>
                    <span className="font-medium text-foreground">
                      {inc.title}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Input / Output JSON */}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-md border border-neutral-800 bg-neutral-950/70 p-3">
              <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Input
              </div>
              <pre className="max-h-56 overflow-auto font-mono text-xs text-neutral-300">
                {currentEvent.input !== null && currentEvent.input !== undefined
                  ? JSON.stringify(currentEvent.input, null, 2)
                  : "null"}
              </pre>
            </div>
            <div className="rounded-md border border-neutral-800 bg-neutral-950/70 p-3">
              <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Output
              </div>
              <pre className="max-h-56 overflow-auto font-mono text-xs text-neutral-300">
                {currentEvent.output !== null &&
                currentEvent.output !== undefined
                  ? JSON.stringify(currentEvent.output, null, 2)
                  : "null"}
              </pre>
            </div>
          </div>
        </div>

        {/* Side Panel: Running Totals */}
        <div className="rounded-xl border border-border bg-card p-4 h-fit space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Running totals at this step
          </h3>
          <dl className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">Cumulative tokens</dt>
              <dd className="font-mono font-semibold tabular-nums text-foreground">
                {totals.cumulativeTokens.toLocaleString()}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">Cumulative cost</dt>
              <dd className="font-mono font-semibold tabular-nums text-foreground">
                {formatCost(totals.cumulativeCostUsd)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">Elapsed time</dt>
              <dd className="font-mono font-semibold tabular-nums text-foreground">
                {formatDurationMs(totals.elapsedMs)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">Tool calls so far</dt>
              <dd className="font-mono font-semibold tabular-nums text-foreground">
                {totals.toolCallsSoFar}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">Failures so far</dt>
              <dd
                className={`font-mono font-semibold tabular-nums ${
                  totals.failuresSoFar > 0 ? "text-red-400" : "text-foreground"
                }`}
              >
                {totals.failuresSoFar}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
