import { AppShell } from "@/components/app-shell";
import { Card, PageHeader, StatCard } from "@/components/ui";
import { requirePageAdmin } from "@/lib/auth/page-guard";
import { formatLatency, formatNumber, formatPercent } from "@/lib/utils";
import { getAdminDashboard } from "@/services/admin/dashboard-service";

export default async function DashboardPage() {
  const actor = await requirePageAdmin();
  const dashboard = await getAdminDashboard(actor);

  return (
    <AppShell actor={actor} pathname="/">
      <PageHeader
        eyebrow="Control plane"
        title="Gateway operations at a glance"
        description="This dashboard condenses the current service graph, route inventory, and reliability pressure into a read model tailored for operators."
      />

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard helper="Scoped by your role and service memberships." label="Services" value={formatNumber(dashboard.serviceCount)} />
        <StatCard helper="Only ACTIVE routes can receive live traffic." label="Active routes" value={formatNumber(dashboard.activeRouteCount)} />
        <StatCard helper="Issued gateway credentials currently enabled." label="Active clients" value={formatNumber(dashboard.activeClientCount)} />
        <StatCard helper="Average latency across the last hour." label="Latency" value={formatLatency(dashboard.avgLatencyMs)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <p className="text-xs uppercase tracking-[0.24em] text-ink-300">Traffic pulse</p>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            <div>
              <p className="text-sm text-ink-300">Requests last hour</p>
              <p className="mt-2 font-display text-4xl text-white">{formatNumber(dashboard.requestsLastHour)}</p>
            </div>
            <div>
              <p className="text-sm text-ink-300">Rate-limited</p>
              <p className="mt-2 font-display text-4xl text-white">{formatNumber(dashboard.rateLimitedRequestsLastHour)}</p>
            </div>
            <div>
              <p className="text-sm text-ink-300">Error rate</p>
              <p className="mt-2 font-display text-4xl text-white">{formatPercent(dashboard.errorRate)}</p>
            </div>
          </div>
        </Card>

        <Card>
          <p className="text-xs uppercase tracking-[0.24em] text-ink-300">Circuit alerts</p>
          <div className="mt-4 space-y-3">
            {dashboard.recentAlerts.length === 0 ? (
              <p className="text-sm text-ink-200">No open or half-open circuits right now.</p>
            ) : (
              dashboard.recentAlerts.map((alert) => (
                <div key={alert.routeKey} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <p className="text-sm font-semibold text-white">{alert.routeKey}</p>
                  <p className="mt-1 text-sm text-ink-200">{alert.serviceName}</p>
                  <p className="mt-2 text-xs uppercase tracking-[0.24em] text-coral">
                    {alert.state} · {alert.failureCount} recent failures
                  </p>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
