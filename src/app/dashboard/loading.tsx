export default function DashboardLoading() {
  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <div className="h-8 w-52 animate-pulse rounded-md bg-neutral-800/70" />
        <div className="h-4 w-96 max-w-full animate-pulse rounded-md bg-neutral-800/40" />
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl border border-border bg-card p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="h-3.5 w-24 animate-pulse rounded bg-neutral-800/60" />
              <div className="h-4 w-4 animate-pulse rounded bg-neutral-800/50" />
            </div>
            <div className="h-7 w-16 animate-pulse rounded bg-neutral-800/70" />
            <div className="h-3 w-28 animate-pulse rounded bg-neutral-800/40" />
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-border bg-card p-6 space-y-4">
        <div className="h-5 w-44 animate-pulse rounded bg-neutral-800/70" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-lg border border-border/80 bg-neutral-900/40"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
