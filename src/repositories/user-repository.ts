/**
 * What this file does:
 * Encapsulates user lookups used by auth, admin forms, and ownership assignments.
 * What calls it:
 * src/services/auth/auth-service.ts and src/services/admin/gateway-client-service.ts.
 * What it calls:
 * Prisma via src/lib/prisma.ts.
 * One thing a junior engineer would likely get wrong:
 * Returning full user rows everywhere, including password hashes, instead of selecting only what downstream code needs.
 */
import { prisma } from "@/lib/prisma";

export async function findUserByEmail(email: string) {
  return prisma.user.findUnique({
    where: { email }
  });
}

export async function findUserById(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true
    }
  });
}

export async function listUsers() {
  return prisma.user.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      email: true,
      name: true,
      role: true
    }
  });
}
