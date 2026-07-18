/**
 * What this file does:
 * Produces an explicit access scope describing which services the current admin may touch.
 * What calls it:
 * src/lib/middleware/with-admin-access.ts and service-layer authorization checks.
 * What it calls:
 * src/repositories/service-membership-repository.ts.
 * One thing a junior engineer would likely get wrong:
 * Performing the membership lookup in every repository query instead of computing once and passing the scope downward.
 */
import { UserRole } from "@prisma/client";

import { listServiceIdsForUser } from "@/repositories/service-membership-repository";

export type AdminAccessScope = {
  userId: string;
  role: UserRole;
  accessibleServiceIds: string[] | null;
};

export async function buildAdminAccessScope(userId: string, role: UserRole): Promise<AdminAccessScope> {
  if (role === "PLATFORM_ADMIN") {
    return {
      userId,
      role,
      accessibleServiceIds: null
    };
  }

  const serviceIds = await listServiceIdsForUser(userId);

  // ⚠️ SENIOR NOTE: Returning null here would accidentally mean "all services" in repository filters.
  // Restricted roles must always carry a concrete allow-list, even if it is empty.
  return {
    userId,
    role,
    accessibleServiceIds: serviceIds
  };
}

export function scopeCanAccessService(scope: AdminAccessScope, serviceId: string) {
  return scope.accessibleServiceIds === null || scope.accessibleServiceIds.includes(serviceId);
}
