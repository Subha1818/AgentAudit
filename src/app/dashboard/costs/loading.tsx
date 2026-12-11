export default function CostsLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-7 w-44 rounded-md bg-neutral-800" />
          <div className="h-4 w-72 rounded-md bg-neutral-900" />
        </div>
        <div className="h-8 w-48 rounded-lg bg-neutral-800" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-28 rounded-xl border border-border bg-card" />
        ))}
      </div>

      <div className="h-48 rounded-xl border border-border bg-card" />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="h-56 rounded-xl border border-border bg-card" />
        <div className="h-56 rounded-xl border border-border bg-card" />
      </div>
    </div>
  );
}
