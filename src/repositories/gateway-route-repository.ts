/**
 * What this file does:
 * Owns route persistence, route-level state changes, and the gateway lookup query used at request time.
 * What calls it:
 * src/services/admin/gateway-route-service.ts and src/services/gateway/gateway-execution-service.ts.
 * What it calls:
 * Prisma via src/lib/prisma.ts or a transactional DbClient.
 * One thing a junior engineer would likely get wrong:
 * Reusing the admin-facing route query for the live gateway path and accidentally requiring joins that hurt hot-path latency.
 */
import { GatewayRouteStatus, HttpMethod } from "@prisma/client";

import type { AdminAccessScope } from "@/lib/auth/access-scope";
import { prisma } from "@/lib/prisma";
import type { PolicySummary, RouteListItem } from "@/types/admin";

import type { DbClient } from "./db";

function scopedRouteWhere(scope: AdminAccessScope) {
  if (scope.accessibleServiceIds === null) {
    return {};
  }

  return {
    serviceId: {
      in: scope.accessibleServiceIds
    }
  };
}

export async function listAccessibleRoutes(scope: AdminAccessScope): Promise<RouteListItem[]> {
  const routes = await prisma.gatewayRoute.findMany({
    where: scopedRouteWhere(scope),
    include: {
      service: {
        select: {
          name: true
        }
      },
      _count: {
        select: {
          policies: true
        }
      }
    },
    orderBy: [{ service: { name: "asc" } }, { name: "asc" }]
  });

  return routes.map((route) => ({
    id: route.id,
    name: route.name,
    routeKey: route.routeKey,
    status: route.status,
    method: route.method,
    serviceName: route.service.name,
    cacheTtlSeconds: route.cacheTtlSeconds,
    policyCount: route._count.policies
  }));
}

export async function findAccessibleRouteById(scope: AdminAccessScope, routeId: string) {
  return prisma.gatewayRoute.findFirst({
    where: {
      id: routeId,
      ...scopedRouteWhere(scope)
    },
    include: {
      service: true,
      policies: true,
      clients: true,
      circuitBreaker: true
    }
  });
}

export async function createGatewayRoute(
  db: DbClient,
  input: {
    serviceId: string;
    name: string;
    routeKey: string;
    pathTemplate: string;
    method: HttpMethod;
    requiresAuth: boolean;
    allowedScopes: string[];
    requestSchema: unknown;
    cacheTtlSeconds: number | null;
    cacheMethods: string[];
    circuitFailureThreshold: number;
    circuitRecoveryWindowSec: number;
    policies: PolicySummary[];
  }
) {
  return db.gatewayRoute.create({
    data: {
      serviceId: input.serviceId,
      name: input.name,
      routeKey: input.routeKey,
      pathTemplate: input.pathTemplate,
      method: input.method,
      requiresAuth: input.requiresAuth,
      allowedScopes: input.allowedScopes,
      requestSchema: input.requestSchema,
      cacheTtlSeconds: input.cacheTtlSeconds,
      cacheMethods: input.cacheMethods,
      circuitFailureThreshold: input.circuitFailureThreshold,
      circuitRecoveryWindowSec: input.circuitRecoveryWindowSec,
      policies: {
        create: input.policies
      },
      circuitBreaker: {
        create: {}
      }
    },
    include: {
      policies: true,
      circuitBreaker: true
    }
  });
}

export async function updateGatewayRouteStatus(
  db: DbClient,
  routeId: string,
  status: GatewayRouteStatus
) {
  return db.gatewayRoute.update({
    where: { id: routeId },
    data: { status }
  });
}

export async function findGatewayRouteForExecution(routeKey: string, method: HttpMethod) {
  return prisma.gatewayRoute.findFirst({
    where: {
      routeKey,
      method,
      status: {
        in: ["ACTIVE", "DEGRADED"]
      }
    },
    include: {
      service: true,
      policies: true,
      circuitBreaker: true,
      clients: {
        include: {
          client: true
        }
      }
    }
  });
}
