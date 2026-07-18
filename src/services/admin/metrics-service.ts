/**
 * What this file does:
 * Returns scoped operational metrics for the admin metrics screen.
 * What calls it:
 * src/app/api/admin/metrics/route.ts and src/app/metrics/page.tsx.
 * What it calls:
 * src/repositories/gateway-metrics-repository.ts and src/lib/auth/permissions.ts.
 * One thing a junior engineer would likely get wrong:
 * Forgetting that metrics can still leak sensitive traffic patterns if access scoping is skipped.
 */
import { canViewMetrics } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { getMetricSnapshots } from "@/repositories/gateway-metrics-repository";

import type { AdminActor } from "../auth/auth-service";

export async function getMetrics(actor: AdminActor) {
  if (!canViewMetrics(actor.role)) {
    throw new AppError(403, "You do not have permission to view metrics");
  }

  return getMetricSnapshots(actor);
}
