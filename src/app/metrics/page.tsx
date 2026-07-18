import { AppShell } from "@/components/app-shell";
import { MetricsTable } from "@/components/metrics-table";
import { PageHeader } from "@/components/ui";
import { requirePageAdmin } from "@/lib/auth/page-guard";
import { getMetrics } from "@/services/admin/metrics-service";

export default async function MetricsPage() {
  const actor = await requirePageAdmin();
  const metrics = await getMetrics(actor);

  return (
    <AppShell actor={actor} pathname="/metrics">
      <PageHeader
        eyebrow="Operations telemetry"
        title="Latency, success, and throttle pressure"
        description="Metrics are a separate read model over request logs so the UI can inspect behavior without coupling itself to live gateway execution."
      />
      <MetricsTable initialData={metrics} />
    </AppShell>
  );
}
