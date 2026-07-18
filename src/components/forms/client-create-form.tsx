"use client";

import { useState } from "react";

import { useCreateClient } from "@/hooks/use-create-client";

export function ClientCreateForm({
  users,
  routes
}: {
  users: Array<{ id: string; name: string }>;
  routes: Array<{ id: string; name: string; serviceName: string }>;
}) {
  const mutation = useCreateClient();
  const [issuedKey, setIssuedKey] = useState<string | null>(null);

  return (
    <form
      className="grid gap-3 md:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);

        const response = await mutation.mutateAsync({
          name: formData.get("name"),
          clientKey: formData.get("clientKey"),
          ownerUserId: formData.get("ownerUserId"),
          allowedScopes: String(formData.get("allowedScopes")).split(",").map((value) => value.trim()),
          routeIds: formData.getAll("routeIds")
        });

        setIssuedKey(response.data.plainTextApiKey);
        event.currentTarget.reset();
      }}
    >
      <input className="rounded-2xl bg-white/10 px-4 py-3" name="name" placeholder="mobile-app" required />
      <input className="rounded-2xl bg-white/10 px-4 py-3" name="clientKey" placeholder="mobile-app" required />
      <select className="rounded-2xl bg-white/10 px-4 py-3" name="ownerUserId" required>
        <option value="">Choose owner</option>
        {users.map((user) => (
          <option key={user.id} value={user.id}>
            {user.name}
          </option>
        ))}
      </select>
      <input className="rounded-2xl bg-white/10 px-4 py-3" defaultValue="billing.read" name="allowedScopes" placeholder="billing.read" required />
      <label className="md:col-span-2 text-sm text-ink-200">Route entitlements</label>
      <div className="md:col-span-2 grid gap-2 md:grid-cols-2">
        {routes.map((route) => (
          <label key={route.id} className="flex items-center gap-2 rounded-2xl bg-white/5 px-4 py-3 text-sm">
            <input name="routeIds" type="checkbox" value={route.id} />
            <span>
              {route.serviceName}: {route.name}
            </span>
          </label>
        ))}
      </div>
      <div className="md:col-span-2 flex flex-col gap-2">
        <button className="w-fit rounded-2xl bg-coral px-5 py-3 font-semibold text-ink-950" disabled={mutation.isPending} type="submit">
          {mutation.isPending ? "Issuing..." : "Issue client"}
        </button>
        {issuedKey ? <p className="text-sm text-gold">One-time API key: {issuedKey}</p> : null}
        {mutation.error ? <p className="text-sm text-coral">{mutation.error.message}</p> : null}
      </div>
    </form>
  );
}
