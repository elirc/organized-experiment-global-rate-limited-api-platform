"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { fetchJson } from "@/lib/fetch-json";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: async (input: { email: string; password: string }) => {
      return fetchJson("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(input)
      });
    },
    onSuccess: () => {
      router.push("/");
      router.refresh();
    },
    onError: (value) => {
      setError(value.message);
    }
  });

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        mutation.mutate({
          email: String(formData.get("email")),
          password: String(formData.get("password"))
        });
      }}
    >
      <input className="rounded-2xl bg-ink-900/80 px-4 py-3 text-white" name="email" placeholder="admin@pulsegate.dev" required />
      <input className="rounded-2xl bg-ink-900/80 px-4 py-3 text-white" name="password" placeholder="password" required type="password" />
      <button className="rounded-2xl bg-coral px-5 py-3 font-semibold text-ink-950" disabled={mutation.isPending} type="submit">
        {mutation.isPending ? "Signing in..." : "Sign in"}
      </button>
      {error ? <p className="text-sm text-coral">{error}</p> : null}
    </form>
  );
}
