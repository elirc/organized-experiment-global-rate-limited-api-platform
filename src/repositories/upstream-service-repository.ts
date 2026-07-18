/**
 * What this file does:
 * Issues service and node queries while preserving service-level access scoping.
 * What calls it:
 * src/services/admin/upstream-service-service.ts, src/services/admin/dashboard-service.ts,
 * and src/services/gateway/gateway-execution-service.ts.
 * What it calls:
 * Prisma via src/lib/prisma.ts or a transactional DbClient.
 * One thing a junior engineer would likely get wrong:
 * Forgetting to carry the access scope into list queries, which silently leaks another team’s service metadata.
 */
import { HealthStatus } from "@prisma/client";

import type { AdminAccessScope } from "@/lib/auth/access-scope";
import { prisma } from "@/lib/prisma";
import type { ServiceListItem } from "@/types/admin";

import type { DbClient } from "./db";

function scopedServiceWhere(scope: AdminAccessScope) {
  if (scope.accessibleServiceIds === null) {
    return {};
  }

  return {
    id: {
      in: scope.accessibleServiceIds
    }
  };
}

export async function listAccessibleServices(scope: AdminAccessScope): Promise<ServiceListItem[]> {
  const services = await prisma.upstreamService.findMany({
    where: scopedServiceWhere(scope),
    include: {
      _count: {
        select: {
          nodes: true,
          routes: true
        }
      }
    },
    orderBy: { name: "asc" }
  });

  return services.map((service) => ({
    id: service.id,
    name: service.name,
    slug: service.slug,
    description: service.description,
    basePath: service.basePath,
    healthStatus: service.healthStatus,
    nodeCount: service._count.nodes,
    routeCount: service._count.routes
  }));
}

export async function findAccessibleServiceById(scope: AdminAccessScope, serviceId: string) {
  return prisma.upstreamService.findFirst({
    where: {
      id: serviceId,
      ...scopedServiceWhere(scope)
    },
    include: {
      nodes: {
        orderBy: { label: "asc" }
      }
    }
  });
}

export async function createUpstreamService(
  db: DbClient,
  input: {
    name: string;
    slug: string;
    description: string;
    basePath: string;
    nodes: Array<{
      label: string;
      baseUrl: string;
      weight: number;
      timeoutMs: number;
      isActive: boolean;
    }>;
  }
) {
  return db.upstreamService.create({
    data: {
      name: input.name,
      slug: input.slug,
      description: input.description,
      basePath: input.basePath,
      nodes: {
        create: input.nodes
      }
    },
    include: {
      nodes: true
    }
  });
}

export async function updateServiceHealth(db: DbClient, serviceId: string, healthStatus: HealthStatus) {
  return db.upstreamService.update({
    where: { id: serviceId },
    data: { healthStatus }
  });
}

export async function listActiveNodesForService(serviceId: string) {
  return prisma.upstreamNode.findMany({
    where: {
      serviceId,
      isActive: true
    },
    orderBy: [{ weight: "desc" }, { label: "asc" }]
  });
}
