"use client";

import { useTransitionRoute } from "@/hooks/use-transition-route";

export function RouteStatusControl({
  routeId,
  currentStatus
}: {
  routeId: string;
  currentStatus: string;
}) {
  const mutation = useTransitionRoute(routeId);

  return (
    <div className="flex items-center gap-2">
      {["ACTIVE", "PAUSED", "DEGRADED"].map((status) => (
        <button
          key={status}
          className="rounded-xl border border-white/10 px-3 py-2 text-xs text-ink-100 transition hover:bg-white/10"
          disabled={mutation.isPending || currentStatus === status}
          onClick={() => mutation.mutate(status)}
          type="button"
        >
          {status}
        </button>
      ))}
      {mutation.error ? <span className="text-xs text-coral">{mutation.error.message}</span> : null}
    </div>
  );
}
