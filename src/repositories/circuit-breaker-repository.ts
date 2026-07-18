/**
 * What this file does:
 * Stores and updates circuit breaker state for each route.
 * What calls it:
 * src/services/gateway/circuit-breaker-service.ts and dashboard metrics aggregation.
 * What it calls:
 * Prisma via src/lib/prisma.ts or a transactional DbClient.
 * One thing a junior engineer would likely get wrong:
 * Recomputing breaker state from request logs on every request instead of persisting the hot-path state machine.
 */
import { prisma } from "@/lib/prisma";

import type { DbClient } from "./db";

export async function findCircuitBreakerByRouteId(routeId: string) {
  return prisma.circuitBreakerState.findUnique({
    where: { routeId }
  });
}

export async function updateCircuitBreaker(
  db: DbClient,
  routeId: string,
  input: {
    state: "CLOSED" | "OPEN" | "HALF_OPEN";
    failureCount: number;
    lastFailureAt?: Date | null;
    nextRetryAt?: Date | null;
    halfOpenProbeUsed: boolean;
  }
) {
  return db.circuitBreakerState.update({
    where: { routeId },
    data: input
  });
}
