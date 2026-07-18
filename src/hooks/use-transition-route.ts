"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import { fetchJson } from "@/lib/fetch-json";

export function useTransitionRoute(routeId: string) {
  const router = useRouter();

  return useMutation({
    mutationFn: async (status: string) => {
      return fetchJson(`/api/admin/routes/${routeId}/status`, {
        method: "POST",
        body: JSON.stringify({ status })
      });
    },
    onSuccess: () => {
      router.refresh();
    }
  });
}
