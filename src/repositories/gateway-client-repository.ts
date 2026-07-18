/**
 * What this file does:
 * Handles gateway client persistence and the auth lookup used by the live gateway path.
 * What calls it:
 * src/services/admin/gateway-client-service.ts and src/services/gateway/gateway-execution-service.ts.
 * What it calls:
 * Prisma via src/lib/prisma.ts or a transactional DbClient.
 * One thing a junior engineer would likely get wrong:
 * Querying clients without checking route membership, which turns a valid API key into broad platform access.
 */
import type { AdminAccessScope } from "@/lib/auth/access-scope";
import { prisma } from "@/lib/prisma";
import type { ClientListItem } from "@/types/admin";

import type { DbClient } from "./db";

function scopedClientWhere(scope: AdminAccessScope) {
  if (scope.accessibleServiceIds === null) {
    return {};
  }

  return {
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
}

export async function listAccessibleClients(scope: AdminAccessScope): Promise<ClientListItem[]> {
  const clients = await prisma.gatewayClient.findMany({
    where: scopedClientWhere(scope),
    include: {
      owner: {
        select: {
          name: true
        }
      },
      _count: {
        select: {
          routes: true
        }
      }
    },
    orderBy: { name: "asc" }
  });

  return clients.map((client) => ({
    id: client.id,
    name: client.name,
    clientKey: client.clientKey,
    status: client.status,
    ownerName: client.owner.name,
    routeCount: client._count.routes
  }));
}

export async function createGatewayClient(
  db: DbClient,
  input: {
    name: string;
    clientKey: string;
    apiKeyHash: string;
    ownerUserId: string;
    allowedScopes: string[];
    routeIds: string[];
  }
) {
  return db.gatewayClient.create({
    data: {
      name: input.name,
      clientKey: input.clientKey,
      apiKeyHash: input.apiKeyHash,
      ownerUserId: input.ownerUserId,
      allowedScopes: input.allowedScopes,
      routes: {
        create: input.routeIds.map((routeId) => ({
          routeId
        }))
      }
    },
    include: {
      routes: true
    }
  });
}

export async function findGatewayClientForAuth(clientKey: string, routeId: string) {
  return prisma.gatewayClient.findFirst({
    where: {
      clientKey,
      status: "ACTIVE",
      routes: {
        some: {
          routeId
        }
      }
    }
  });
}
