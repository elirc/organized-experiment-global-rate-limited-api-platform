"use client";

import { useState } from "react";

import { useCreateService } from "@/hooks/use-create-service";

export function ServiceCreateForm() {
  const mutation = useCreateService();
  const [message, setMessage] = useState<string | null>(null);

  return (
    <form
      className="grid gap-3 md:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);

        await mutation.mutateAsync({
          name: formData.get("name"),
          slug: formData.get("slug"),
          description: formData.get("description"),
          basePath: formData.get("basePath"),
          nodes: [
            {
              label: formData.get("nodeLabel"),
              baseUrl: formData.get("nodeBaseUrl"),
              weight: Number(formData.get("nodeWeight")),
              timeoutMs: Number(formData.get("nodeTimeoutMs")),
              isActive: true
            }
          ]
        });

        setMessage("Service created. Add more nodes later through the repository/service layer.");
        event.currentTarget.reset();
      }}
    >
      <input className="rounded-2xl bg-white/10 px-4 py-3" name="name" placeholder="Billing API" required />
      <input className="rounded-2xl bg-white/10 px-4 py-3" name="slug" placeholder="billing-api" required />
      <input className="rounded-2xl bg-white/10 px-4 py-3 md:col-span-2" name="description" placeholder="Gateway-managed upstream service" required />
      <input className="rounded-2xl bg-white/10 px-4 py-3" name="basePath" placeholder="/v1" required />
      <input className="rounded-2xl bg-white/10 px-4 py-3" name="nodeLabel" placeholder="primary-us-west" required />
      <input className="rounded-2xl bg-white/10 px-4 py-3" name="nodeBaseUrl" placeholder="https://billing.internal" required />
      <input className="rounded-2xl bg-white/10 px-4 py-3" defaultValue="1" min={1} name="nodeWeight" type="number" />
      <input className="rounded-2xl bg-white/10 px-4 py-3" defaultValue="3000" min={500} name="nodeTimeoutMs" type="number" />
      <div className="md:col-span-2 flex items-center gap-3">
        <button className="rounded-2xl bg-coral px-5 py-3 font-semibold text-ink-950" disabled={mutation.isPending} type="submit">
          {mutation.isPending ? "Creating..." : "Create service"}
        </button>
        {message ? <p className="text-sm text-moss">{message}</p> : null}
        {mutation.error ? <p className="text-sm text-coral">{mutation.error.message}</p> : null}
      </div>
    </form>
  );
}
