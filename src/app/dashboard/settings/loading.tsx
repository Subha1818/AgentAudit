export default function SettingsLoading() {
  return (
    <div className="max-w-4xl space-y-6">
      <div className="space-y-2">
        <div className="h-8 w-36 animate-pulse rounded-md bg-neutral-800/70" />
        <div className="h-4 w-80 animate-pulse rounded-md bg-neutral-800/40" />
      </div>

      <div className="space-y-4">
        <div className="rounded-xl border border-border bg-card p-6 space-y-5">
          <div className="space-y-2">
            <div className="h-5 w-28 animate-pulse rounded bg-neutral-800/70" />
            <div className="h-3.5 w-64 animate-pulse rounded bg-neutral-800/40" />
          </div>
          <div className="flex gap-3">
            <div className="h-9 w-72 animate-pulse rounded-md bg-neutral-800/60" />
            <div className="h-9 w-32 animate-pulse rounded-md bg-neutral-800/70" />
          </div>
          <div className="overflow-hidden rounded-lg border border-border divide-y divide-border">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between p-4">
                <div className="space-y-2">
                  <div className="h-4 w-40 animate-pulse rounded bg-neutral-800/70" />
                  <div className="h-3 w-56 animate-pulse rounded bg-neutral-800/40" />
                </div>
                <div className="h-8 w-20 animate-pulse rounded-md bg-neutral-800/60" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
