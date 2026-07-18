"use client";

import { useQuery } from "@tanstack/react-query";

import { fetchJson } from "@/lib/fetch-json";
import type { MetricSnapshot } from "@/types/admin";

export function useAdminMetrics(initialData: MetricSnapshot[]) {
  return useQuery({
    queryKey: ["admin-metrics"],
    queryFn: async () => {
      const payload = await fetchJson<MetricSnapshot[]>("/api/admin/metrics");
      return payload.data;
    },
    initialData
  });
}
