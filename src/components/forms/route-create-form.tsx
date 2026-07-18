"use client";

import { useState } from "react";

import { useCreateRoute } from "@/hooks/use-create-route";

export function RouteCreateForm({
  services
}: {
  services: Array<{ id: string; name: string }>;
}) {
  const mutation = useCreateRoute();
  const [message, setMessage] = useState<string | null>(null);

  return (
    <form
      className="grid gap-3 md:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);

        await mutation.mutateAsync({
          serviceId: formData.get("serviceId"),
          name: formData.get("name"),
          routeKey: formData.get("routeKey"),
          pathTemplate: formData.get("pathTemplate"),
          method: formData.get("method"),
          requiresAuth: true,
          allowedScopes: String(formData.get("allowedScopes")).split(",").map((value) => value.trim()),
          requestSchema: {
            body: [],
            query: [],
            headers: [{ name: "x-client-key", type: "string", required: true }]
          },
          cacheTtlSeconds: Number(formData.get("cacheTtlSeconds")) || null,
          cacheMethods: ["GET"],
          circuitFailureThreshold: Number(formData.get("circuitFailureThreshold")),
          circuitRecoveryWindowSec: Number(formData.get("circuitRecoveryWindowSec")),
          policies: [
            {
              name: "client-default",
              algorithm: formData.get("algorithm"),
              scope: formData.get("scope"),
              maxRequests: Number(formData.get("maxRequests")),
              windowSeconds: Number(formData.get("windowSeconds")),
              refillRatePerSec:
                formData.get("algorithm") === "TOKEN_BUCKET" ? Number(formData.get("refillRatePerSec")) : null,
              burstCapacity:
                formData.get("algorithm") === "TOKEN_BUCKET" ? Number(formData.get("burstCapacity")) : null
            }
          ]
        });

        setMessage("Route created in DRAFT. Promote it through the status controls after review.");
        event.currentTarget.reset();
      }}
    >
      <select className="rounded-2xl bg-white/10 px-4 py-3" name="serviceId" required>
        <option value="">Choose service</option>
        {services.map((service) => (
          <option key={service.id} value={service.id}>
            {service.name}
          </option>
        ))}
      </select>
      <input className="rounded-2xl bg-white/10 px-4 py-3" name="name" placeholder="List invoices" required />
      <input className="rounded-2xl bg-white/10 px-4 py-3" name="routeKey" placeholder="billing-list-invoices" required />
      <input className="rounded-2xl bg-white/10 px-4 py-3" name="pathTemplate" placeholder="/invoices" required />
      <select className="rounded-2xl bg-white/10 px-4 py-3" defaultValue="GET" name="method">
        {["GET", "POST", "PUT", "PATCH", "DELETE"].map((method) => (
          <option key={method} value={method}>
            {method}
          </option>
        ))}
      </select>
      <input className="rounded-2xl bg-white/10 px-4 py-3" defaultValue="billing.read" name="allowedScopes" placeholder="billing.read,billing.write" required />
      <input className="rounded-2xl bg-white/10 px-4 py-3" defaultValue="60" min={0} name="cacheTtlSeconds" type="number" />
      <select className="rounded-2xl bg-white/10 px-4 py-3" defaultValue="SLIDING_WINDOW" name="algorithm">
        <option value="SLIDING_WINDOW">Sliding window</option>
        <option value="TOKEN_BUCKET">Token bucket</option>
      </select>
      <select className="rounded-2xl bg-white/10 px-4 py-3" defaultValue="CLIENT" name="scope">
        <option value="CLIENT">Per client</option>
        <option value="END_USER">Per end user</option>
      </select>
      <input className="rounded-2xl bg-white/10 px-4 py-3" defaultValue="120" min={1} name="maxRequests" type="number" />
      <input className="rounded-2xl bg-white/10 px-4 py-3" defaultValue="60" min={1} name="windowSeconds" type="number" />
      <input className="rounded-2xl bg-white/10 px-4 py-3" defaultValue="2" min={1} name="refillRatePerSec" type="number" />
      <input className="rounded-2xl bg-white/10 px-4 py-3" defaultValue="20" min={1} name="burstCapacity" type="number" />
      <input className="rounded-2xl bg-white/10 px-4 py-3" defaultValue="5" min={1} name="circuitFailureThreshold" type="number" />
      <input className="rounded-2xl bg-white/10 px-4 py-3" defaultValue="30" min={5} name="circuitRecoveryWindowSec" type="number" />
      <div className="md:col-span-2 flex items-center gap-3">
        <button className="rounded-2xl bg-coral px-5 py-3 font-semibold text-ink-950" disabled={mutation.isPending} type="submit">
          {mutation.isPending ? "Creating..." : "Create route"}
        </button>
        {message ? <p className="text-sm text-moss">{message}</p> : null}
        {mutation.error ? <p className="text-sm text-coral">{mutation.error.message}</p> : null}
      </div>
    </form>
  );
}
