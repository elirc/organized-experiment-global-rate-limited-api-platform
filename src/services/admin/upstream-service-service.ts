/**
 * What this file does:
 * Implements service management rules, including scope-aware reads and service creation.
 * What calls it:
 * src/app/api/admin/services/route.ts and server-rendered admin pages.
 * What it calls:
 * src/repositories/upstream-service-repository.ts and src/lib/auth/permissions.ts.
 * One thing a junior engineer would likely get wrong:
 * Letting any role with read access also create services because the route "already required login".
 */
import { canManageService } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  createUpstreamService,
  findAccessibleServiceById,
  listAccessibleServices
} from "@/repositories/upstream-service-repository";
import type { AdminActor } from "@/services/auth/auth-service";

export async function listServices(actor: AdminActor) {
  return listAccessibleServices(actor);
}

export async function getServiceDetail(actor: AdminActor, serviceId: string) {
  const service = await findAccessibleServiceById(actor, serviceId);

  if (!service) {
    throw new AppError(404, "Service not found");
  }

  return service;
}

export async function createService(
  actor: AdminActor,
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
  if (!canManageService(actor.role)) {
    throw new AppError(403, "You do not have permission to create services");
  }

  return prisma.$transaction(async (tx) => {
    return createUpstreamService(tx, input);
  });
}
