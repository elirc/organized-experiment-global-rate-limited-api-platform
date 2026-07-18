import { ok } from "@/lib/http/api-response";
import { withAdminAccess } from "@/lib/middleware/with-admin-access";
import { getMetrics } from "@/services/admin/metrics-service";

export const GET = withAdminAccess("metrics:read", async (_request, actor) => {
  const metrics = await getMetrics(actor);
  return ok(metrics);
});
