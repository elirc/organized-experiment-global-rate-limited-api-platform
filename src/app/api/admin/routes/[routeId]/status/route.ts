import { NextRequest } from "next/server";

import { ok } from "@/lib/http/api-response";
import { withAdminAccess } from "@/lib/middleware/with-admin-access";
import { readJsonBody } from "@/lib/http/request";
import { routeStatusTransitionSchema } from "@/lib/validation/admin-route-schemas";
import { transitionRouteStatus } from "@/services/admin/gateway-route-service";

export const POST = withAdminAccess("routes:write", async (request: NextRequest, actor) => {
  const routeId = request.nextUrl.pathname.split("/").at(-2);
  const body = await readJsonBody<unknown>(request);
  const input = routeStatusTransitionSchema.parse(body);
  const route = await transitionRouteStatus(actor, routeId ?? "", input.status);
  return ok(route);
});
