export default function ApprovalsLoading() {
  return (
    <div className="space-y-8 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-7 w-40 rounded-md bg-neutral-800" />
          <div className="h-4 w-80 rounded-md bg-neutral-900" />
        </div>
        <div className="h-7 w-16 rounded-full bg-neutral-800" />
      </div>

      <div className="space-y-3">
        <div className="h-4 w-24 rounded bg-neutral-800" />
        <div className="h-40 rounded-xl border border-border bg-card" />
      </div>

      <div className="space-y-3">
        <div className="h-4 w-20 rounded bg-neutral-800" />
        <div className="h-64 rounded-xl border border-border bg-card" />
      </div>
    </div>
  );
}
