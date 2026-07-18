/**
 * What this file does:
 * Owns admin login and the current-actor lookup used by pages and API handlers.
 * What calls it:
 * src/app/api/auth/login/route.ts, src/lib/middleware/with-admin-access.ts, and server-rendered pages.
 * What it calls:
 * src/repositories/user-repository.ts, src/lib/auth/password.ts, and src/lib/auth/session.ts.
 * One thing a junior engineer would likely get wrong:
 * Returning a user from login without creating a durable session boundary, which forces every route to re-implement auth.
 */
import { UserRole } from "@prisma/client";

import { buildAdminAccessScope } from "@/lib/auth/access-scope";
import { verifyPassword } from "@/lib/auth/password";
import { clearSessionCookie, createSessionCookie, getSession } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { findUserByEmail, findUserById } from "@/repositories/user-repository";

export type AdminActor = {
  userId: string;
  role: UserRole;
  email: string;
  name: string;
  accessibleServiceIds: string[] | null;
};

export async function loginAdmin(email: string, password: string) {
  const user = await findUserByEmail(email);

  if (!user || !verifyPassword(password, user.passwordHash)) {
    throw new AppError(401, "Invalid email or password");
  }

  await createSessionCookie(user.id, user.role);

  return {
    id: user.id,
    email: user.email,
    role: user.role,
    name: user.name
  };
}

export async function logoutAdmin() {
  await clearSessionCookie();
}

export async function requireCurrentAdmin(): Promise<AdminActor> {
  const session = await getSession();

  if (!session) {
    throw new AppError(401, "Not authenticated");
  }

  const user = await findUserById(session.userId);

  if (!user) {
    throw new AppError(401, "Session user was not found");
  }

  const scope = await buildAdminAccessScope(user.id, user.role);

  // ⚠️ SENIOR NOTE: We rebuild access scope on each request so membership revocations take effect immediately.
  // Caching this too aggressively creates stale authorization decisions.
  return {
    userId: user.id,
    role: user.role,
    email: user.email,
    name: user.name,
    accessibleServiceIds: scope.accessibleServiceIds
  };
}
