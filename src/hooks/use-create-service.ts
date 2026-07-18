"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import { fetchJson } from "@/lib/fetch-json";

export function useCreateService() {
  const router = useRouter();

  return useMutation({
    mutationFn: async (input: unknown) => {
      return fetchJson("/api/admin/services", {
        method: "POST",
        body: JSON.stringify(input)
      });
    },
    onSuccess: () => {
      router.refresh();
    }
  });
}
