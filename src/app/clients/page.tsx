import { AppShell } from "@/components/app-shell";
import { ClientCreateForm } from "@/components/forms/client-create-form";
import { Card, PageHeader } from "@/components/ui";
import { requirePageAdmin } from "@/lib/auth/page-guard";
import { listUsers } from "@/repositories/user-repository";
import { listClients } from "@/services/admin/gateway-client-service";
import { listRoutes } from "@/services/admin/gateway-route-service";

export default async function ClientsPage() {
  const actor = await requirePageAdmin();
  const [clients, users, routes] = await Promise.all([listClients(actor), listUsers(), listRoutes(actor)]);

  return (
    <AppShell actor={actor} pathname="/clients">
      <PageHeader
        eyebrow="Consumer auth"
        title="Gateway clients and route entitlements"
        description="Gateway clients are separate from admin users. They carry route memberships and scopes that the live gateway checks on every request."
      />
      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <p className="text-xs uppercase tracking-[0.24em] text-ink-300">Issued clients</p>
          <div className="mt-4 space-y-3">
            {clients.map((client) => (
              <div key={client.id} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <p className="text-lg font-semibold text-white">{client.name}</p>
                <p className="text-sm text-ink-200">
                  {client.clientKey} · owner: {client.ownerName}
                </p>
                <p className="mt-2 text-sm text-ink-300">
                  Status: {client.status} · Route entitlements: {client.routeCount}
                </p>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-[0.24em] text-ink-300">Issue client</p>
          <h2 className="mt-2 font-display text-3xl text-white">Generate a one-time API key</h2>
          <div className="mt-6">
            <ClientCreateForm
              routes={routes.map((route) => ({
                id: route.id,
                name: route.name,
                serviceName: route.serviceName
              }))}
              users={users.map((user) => ({ id: user.id, name: user.name }))}
            />
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
