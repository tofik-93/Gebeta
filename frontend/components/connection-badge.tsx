import type { LiveState } from "@/lib/live";

/** Shows whether the live feed is connected. */
export function ConnectionBadge({ state }: { state: LiveState }) {
  const look = {
    live: ["bg-emerald-500", "Live"],
    connecting: ["bg-amber-400", "Connecting…"],
    offline: ["bg-red-500", "Offline – reconnecting"],
  }[state];
  return (
    <span className="flex items-center gap-2 text-sm text-stone-600" role="status">
      <span className={`size-2.5 rounded-full ${look[0]}`} />
      {look[1]}
    </span>
  );
}
