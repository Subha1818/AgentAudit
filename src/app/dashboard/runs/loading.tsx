export default function RunsLoading() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="h-8 w-32 animate-pulse rounded-md bg-neutral-800/70" />
        <div className="h-4 w-72 animate-pulse rounded-md bg-neutral-800/40" />
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="border-b border-border bg-neutral-900/40 px-4 py-3">
          <div className="grid grid-cols-6 gap-4">
            <div className="h-3.5 w-16 animate-pulse rounded bg-neutral-800/60" />
            <div className="h-3.5 w-14 animate-pulse rounded bg-neutral-800/60" />
            <div className="h-3.5 w-16 animate-pulse rounded bg-neutral-800/60" />
            <div className="ml-auto h-3.5 w-16 animate-pulse rounded bg-neutral-800/60" />
            <div className="ml-auto h-3.5 w-14 animate-pulse rounded bg-neutral-800/60" />
            <div className="ml-auto h-3.5 w-12 animate-pulse rounded bg-neutral-800/60" />
          </div>
        </div>
        <div className="divide-y divide-border">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="grid grid-cols-6 items-center gap-4 px-4 py-3.5">
              <div className="space-y-1.5">
                <div className="h-4 w-36 animate-pulse rounded bg-neutral-800/70" />
                <div className="h-3 w-48 animate-pulse rounded bg-neutral-800/40" />
              </div>
              <div className="h-5 w-16 animate-pulse rounded-full bg-neutral-800/60" />
              <div className="h-3.5 w-32 animate-pulse rounded bg-neutral-800/50" />
              <div className="ml-auto h-3.5 w-12 animate-pulse rounded bg-neutral-800/50" />
              <div className="ml-auto h-3.5 w-14 animate-pulse rounded bg-neutral-800/50" />
              <div className="ml-auto h-3.5 w-16 animate-pulse rounded bg-neutral-800/50" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
