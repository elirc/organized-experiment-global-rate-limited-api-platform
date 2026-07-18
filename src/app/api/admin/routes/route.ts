import { NextRequest } from "next/server";

import { ok } from "@/lib/http/api-response";
import { withAdminAccess } from "@/lib/middleware/with-admin-access";
import { readJsonBody } from "@/lib/http/request";
import { createRouteSchema } from "@/lib/validation/admin-route-schemas";
import { createRoute, listRoutes } from "@/services/admin/gateway-route-service";

export const GET = withAdminAccess("routes:read", async (_request, actor) => {
  const routes = await listRoutes(actor);
  return ok(routes);
});

export const POST = withAdminAccess("routes:write", async (request: NextRequest, actor) => {
  const body = await readJsonBody<unknown>(request);
  const input = createRouteSchema.parse(body);
  const route = await createRoute(actor, input);
  return ok(route, { status: 201 });
});
