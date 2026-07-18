/**
 * What this file does:
 * Records gateway request outcomes and calculates operational metrics for the admin UI.
 * What calls it:
 * src/services/gateway/gateway-execution-service.ts and src/services/admin/metrics-service.ts.
 * What it calls:
 * Prisma via src/lib/prisma.ts.
 * One thing a junior engineer would likely get wrong:
 * Mixing read-model aggregation with live request handling logic instead of keeping metrics writes append-only and queries separate.
 */
import type { AdminAccessScope } from "@/lib/auth/access-scope";
import { prisma } from "@/lib/prisma";
import type { DashboardSnapshot, MetricSnapshot } from "@/types/admin";

export async function createGatewayRequestLog(input: {
  routeId: string;
  clientId?: string;
  endUserKey?: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  upstreamUrl?: string;
  statusCode: number;
  latencyMs: number;
  outcome:
    | "SUCCESS"
    | "REJECTED"
    | "UPSTREAM_ERROR"
    | "SHORT_CIRCUITED"
    | "RATE_LIMITED"
    | "VALIDATION_FAILED"
    | "UNAUTHORIZED";
  cacheHit: boolean;
  requestSizeBytes: number;
  responseSizeBytes: number;
}) {
  return prisma.gatewayRequestLog.create({
    data: input
  });
}

export async function getDashboardSnapshot(scope: AdminAccessScope): Promise<DashboardSnapshot> {
  const serviceFilter =
    scope.accessibleServiceIds === null
      ? {}
      : {
          id: {
            in: scope.accessibleServiceIds
          }
        };

  const routeFilter =
    scope.accessibleServiceIds === null
      ? {}
      : {
          serviceId: {
            in: scope.accessibleServiceIds
          }
        };

  const clientFilter =
    scope.accessibleServiceIds === null
      ? {}
      : {
          routes: {
            some: {
              route: {
                serviceId: {
                  in: scope.accessibleServiceIds
                }
              }
            }
          }
        };

  const oneHourAgo = new Date(Date.now() - 1000 * 60 * 60);

  const [serviceCount, activeRouteCount, activeClientCount, recentLogs, alerts] = await Promise.all([
    prisma.upstreamService.count({ where: serviceFilter }),
    prisma.gatewayRoute.count({ where: { ...routeFilter, status: "ACTIVE" } }),
    prisma.gatewayClient.count({ where: { ...clientFilter, status: "ACTIVE" } }),
    prisma.gatewayRequestLog.findMany({
      where: {
        createdAt: { gte: oneHourAgo },
        route: routeFilter
      }
    }),
    prisma.circuitBreakerState.findMany({
      where: {
        route: routeFilter,
        state: {
          in: ["OPEN", "HALF_OPEN"]
        }
      },
      include: {
        route: {
          include: {
            service: true
          }
        }
      },
      orderBy: { updatedAt: "desc" },
      take: 5
    })
  ]);

  const requestsLastHour = recentLogs.length;
  const rateLimitedRequestsLastHour = recentLogs.filter((log) => log.outcome === "RATE_LIMITED").length;
  const avgLatencyMs =
    requestsLastHour === 0
      ? 0
      : recentLogs.reduce((sum, log) => sum + log.latencyMs, 0) / requestsLastHour;
  const errorRate =
    requestsLastHour === 0
      ? 0
      : recentLogs.filter((log) => log.outcome !== "SUCCESS").length / requestsLastHour;

  return {
    serviceCount,
    activeRouteCount,
    activeClientCount,
    requestsLastHour,
    rateLimitedRequestsLastHour,
    avgLatencyMs,
    errorRate,
    recentAlerts: alerts.map((alert) => ({
      routeKey: alert.route.routeKey,
      serviceName: alert.route.service.name,
      state: alert.state,
      failureCount: alert.failureCount
    }))
  };
}

export async function getMetricSnapshots(scope: AdminAccessScope): Promise<MetricSnapshot[]> {
  const routeFilter =
    scope.accessibleServiceIds === null
      ? {}
      : {
          serviceId: {
            in: scope.accessibleServiceIds
          }
        };

  const routes = await prisma.gatewayRoute.findMany({
    where: routeFilter,
    include: {
      service: true,
      requestLogs: {
        orderBy: { createdAt: "desc" },
        take: 200
      }
    },
    orderBy: [{ service: { name: "asc" } }, { name: "asc" }]
  });

  return routes.map((route) => {
    const requestCount = route.requestLogs.length;
    const successCount = route.requestLogs.filter((log) => log.outcome === "SUCCESS").length;
    const rateLimitedCount = route.requestLogs.filter((log) => log.outcome === "RATE_LIMITED").length;
    const avgLatencyMs =
      requestCount === 0
        ? 0
        : route.requestLogs.reduce((sum, log) => sum + log.latencyMs, 0) / requestCount;

    return {
      routeKey: route.routeKey,
      serviceName: route.service.name,
      successRate: requestCount === 0 ? 1 : successCount / requestCount,
      avgLatencyMs,
      requestCount,
      rateLimitedCount
    };
  });
}
