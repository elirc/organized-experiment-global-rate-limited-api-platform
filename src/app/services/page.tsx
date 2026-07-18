import { AppShell } from "@/components/app-shell";
import { ServiceCreateForm } from "@/components/forms/service-create-form";
import { Card, PageHeader } from "@/components/ui";
import { requirePageAdmin } from "@/lib/auth/page-guard";
import { listServices } from "@/services/admin/upstream-service-service";

export default async function ServicesPage() {
  const actor = await requirePageAdmin();
  const services = await listServices(actor);

  return (
    <AppShell actor={actor} pathname="/services">
      <PageHeader
        eyebrow="Upstream topology"
        title="Services and node pools"
        description="Each service owns its upstream nodes and becomes the parent boundary for routes, memberships, and operational health."
      />
      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <p className="text-xs uppercase tracking-[0.24em] text-ink-300">Scoped service inventory</p>
          <div className="mt-4 space-y-3">
            {services.map((service) => (
              <div key={service.id} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-lg font-semibold text-white">{service.name}</p>
                    <p className="text-sm text-ink-200">{service.description}</p>
                  </div>
                  <span className="rounded-full bg-moss/20 px-3 py-1 text-xs uppercase tracking-[0.24em] text-moss">
                    {service.healthStatus}
                  </span>
                </div>
                <p className="mt-3 text-sm text-ink-300">
                  {service.basePath} · {service.nodeCount} nodes · {service.routeCount} routes
                </p>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-[0.24em] text-ink-300">Create service</p>
          <h2 className="mt-2 font-display text-3xl text-white">Add an upstream cluster</h2>
          <div className="mt-6">
            <ServiceCreateForm />
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
