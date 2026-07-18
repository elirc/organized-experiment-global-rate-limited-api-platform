/**
 * What this file does:
 * Stores the service assignments that restrict non-admin users to a subset of upstream services.
 * What calls it:
 * src/lib/auth/access-scope.ts and prisma/seed.ts.
 * What it calls:
 * Prisma via src/lib/prisma.ts.
 * One thing a junior engineer would likely get wrong:
 * Treating membership as only a UI concern and not reusing the same relation for server-side scoping.
 */
import { prisma } from "@/lib/prisma";

export async function listServiceIdsForUser(userId: string) {
  const rows = await prisma.serviceMembership.findMany({
    where: { userId },
    select: { serviceId: true }
  });

  return rows.map((row) => row.serviceId);
}
