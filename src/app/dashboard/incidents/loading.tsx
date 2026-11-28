export default function IncidentsLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-7 w-36 rounded-md bg-neutral-800" />
          <div className="h-4 w-72 rounded-md bg-neutral-900" />
        </div>
        <div className="h-7 w-16 rounded-full bg-neutral-800" />
      </div>

      <div className="flex gap-2">
        <div className="h-8 w-20 rounded-md bg-neutral-800" />
        <div className="h-8 w-24 rounded-md bg-neutral-900" />
        <div className="h-8 w-16 rounded-md bg-neutral-900" />
      </div>

      <div className="h-80 rounded-xl border border-border bg-card" />
    </div>
  );
}
