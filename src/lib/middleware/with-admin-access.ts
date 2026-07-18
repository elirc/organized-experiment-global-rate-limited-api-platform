/**
 * What this file does:
 * Wraps admin route handlers with session verification, role capability checks, and consistent error handling.
 * What calls it:
 * src/app/api/admin/**/route.ts files.
 * What it calls:
 * src/services/auth/auth-service.ts, src/lib/auth/permissions.ts, and src/lib/http/api-response.ts.
 * One thing a junior engineer would likely get wrong:
 * Performing the auth check after parsing and acting on request input, which wastes resources and sometimes leaks information.
 */
import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";

import { roleHasCapability, type Capability } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { fail } from "@/lib/http/api-response";
import { requireCurrentAdmin, type AdminActor } from "@/services/auth/auth-service";

type Handler = (request: NextRequest, actor: AdminActor) => Promise<NextResponse>;

export function withAdminAccess(capability: Capability, handler: Handler) {
  return async function wrappedHandler(request: NextRequest) {
    try {
      const actor = await requireCurrentAdmin();

      if (!roleHasCapability(actor.role, capability)) {
        return fail(403, `Role ${actor.role} cannot perform ${capability}`);
      }

      return await handler(request, actor);
    } catch (error) {
      if (error instanceof AppError) {
        return fail(error.status, error.message, error.details);
      }

      if (error instanceof ZodError) {
        return fail(400, "Invalid request payload", error.flatten());
      }

      return fail(500, "Unexpected server error");
    }
  };
}
