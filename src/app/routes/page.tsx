import { AppShell } from "@/components/app-shell";
import { RouteCreateForm } from "@/components/forms/route-create-form";
import { RouteStatusControl } from "@/components/forms/route-status-control";
import { Card, PageHeader } from "@/components/ui";
import { requirePageAdmin } from "@/lib/auth/page-guard";
import { listRoutes } from "@/services/admin/gateway-route-service";
import { listServices } from "@/services/admin/upstream-service-service";

export default async function RoutesPage() {
  const actor = await requirePageAdmin();
  const [routes, services] = await Promise.all([listRoutes(actor), listServices(actor)]);

  return (
    <AppShell actor={actor} pathname="/routes">
      <PageHeader
        eyebrow="Policy layer"
        title="Routes, limits, and release state"
        description="Routes tie an upstream service to a gateway contract, a resilience envelope, and one or more rate-limit policies."
      />
      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <p className="text-xs uppercase tracking-[0.24em] text-ink-300">Scoped routes</p>
          <div className="mt-4 space-y-3">
            {routes.map((route) => (
              <div key={route.id} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div>
                    <p className="text-lg font-semibold text-white">{route.name}</p>
                    <p className="text-sm text-ink-200">
                      {route.serviceName} · {route.method} · {route.routeKey}
                    </p>
                    <p className="mt-2 text-sm text-ink-300">
                      Status: {route.status} · Policies: {route.policyCount} · Cache TTL:{" "}
                      {route.cacheTtlSeconds ?? "off"}
                    </p>
                  </div>
                  <RouteStatusControl currentStatus={route.status} routeId={route.id} />
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-[0.24em] text-ink-300">Create route</p>
          <h2 className="mt-2 font-display text-3xl text-white">Define a gateway contract</h2>
          <div className="mt-6">
            <RouteCreateForm services={services.map((service) => ({ id: service.id, name: service.name }))} />
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
