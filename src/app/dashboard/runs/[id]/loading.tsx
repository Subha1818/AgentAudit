export default function RunDetailLoading() {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="h-4 w-24 animate-pulse rounded bg-neutral-800/50" />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-52 animate-pulse rounded-md bg-neutral-800/70" />
              <div className="h-5 w-16 animate-pulse rounded-full bg-neutral-800/60" />
              <div className="h-5 w-16 animate-pulse rounded-full bg-neutral-800/60" />
            </div>
            <div className="h-3.5 w-64 animate-pulse rounded bg-neutral-800/40" />
          </div>
          <div className="flex gap-3">
            <div className="h-8 w-36 animate-pulse rounded-md bg-neutral-800/60" />
            <div className="h-8 w-24 animate-pulse rounded-md bg-neutral-800/60" />
            <div className="h-8 w-24 animate-pulse rounded-md bg-neutral-800/60" />
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="border-b border-border bg-neutral-900/40 px-4 py-3">
          <div className="h-3.5 w-44 animate-pulse rounded bg-neutral-800/60" />
        </div>
        <div className="divide-y divide-border">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="space-y-3 p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="h-4 w-6 animate-pulse rounded bg-neutral-800/50" />
                  <div className="h-5 w-20 animate-pulse rounded bg-neutral-800/60" />
                  <div className="h-4 w-32 animate-pulse rounded bg-neutral-800/70" />
                </div>
                <div className="flex gap-4">
                  <div className="h-3.5 w-12 animate-pulse rounded bg-neutral-800/50" />
                  <div className="h-3.5 w-24 animate-pulse rounded bg-neutral-800/50" />
                  <div className="h-3.5 w-16 animate-pulse rounded bg-neutral-800/50" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
