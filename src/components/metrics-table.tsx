"use client";

import { useAdminMetrics } from "@/hooks/use-admin-metrics";
import { formatLatency, formatNumber, formatPercent } from "@/lib/utils";
import type { MetricSnapshot } from "@/types/admin";

import { Card } from "./ui";

export function MetricsTable({ initialData }: { initialData: MetricSnapshot[] }) {
  const metrics = useAdminMetrics(initialData);

  return (
    <Card>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.24em] text-ink-300">Live route metrics</p>
          <h2 className="mt-2 font-display text-3xl text-white">Traffic quality</h2>
        </div>
        <button
          className="rounded-xl border border-white/10 px-3 py-2 text-sm text-ink-100"
          onClick={() => metrics.refetch()}
          type="button"
        >
          Refresh
        </button>
      </div>
      <div className="mt-6 overflow-hidden rounded-2xl border border-white/10">
        <table className="min-w-full divide-y divide-white/10 text-left text-sm">
          <thead className="bg-white/5 text-ink-300">
            <tr>
              <th className="px-4 py-3">Route</th>
              <th className="px-4 py-3">Service</th>
              <th className="px-4 py-3">Success</th>
              <th className="px-4 py-3">Latency</th>
              <th className="px-4 py-3">Requests</th>
              <th className="px-4 py-3">429s</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {metrics.data.map((row) => (
              <tr key={row.routeKey}>
                <td className="px-4 py-3 text-white">{row.routeKey}</td>
                <td className="px-4 py-3">{row.serviceName}</td>
                <td className="px-4 py-3">{formatPercent(row.successRate)}</td>
                <td className="px-4 py-3">{formatLatency(row.avgLatencyMs)}</td>
                <td className="px-4 py-3">{formatNumber(row.requestCount)}</td>
                <td className="px-4 py-3">{formatNumber(row.rateLimitedCount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
