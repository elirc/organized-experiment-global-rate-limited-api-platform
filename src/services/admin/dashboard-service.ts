/**
 * What this file does:
 * Shapes the read model used by the landing dashboard so the UI stays thin.
 * What calls it:
 * src/app/page.tsx and optional dashboard API routes.
 * What it calls:
 * src/repositories/gateway-metrics-repository.ts.
 * One thing a junior engineer would likely get wrong:
 * Re-implementing these aggregates in the page component and coupling rendering to raw persistence queries.
 */
import { getDashboardSnapshot } from "@/repositories/gateway-metrics-repository";

import type { AdminActor } from "../auth/auth-service";

export async function getAdminDashboard(actor: AdminActor) {
  return getDashboardSnapshot(actor);
}
