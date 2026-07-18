import { NextRequest } from "next/server";

import { ok } from "@/lib/http/api-response";
import { withAdminAccess } from "@/lib/middleware/with-admin-access";
import { readJsonBody } from "@/lib/http/request";
import { createServiceSchema } from "@/lib/validation/admin-service-schemas";
import { createService, listServices } from "@/services/admin/upstream-service-service";

export const GET = withAdminAccess("services:read", async (_request, actor) => {
  const services = await listServices(actor);
  return ok(services);
});

export const POST = withAdminAccess("services:write", async (request: NextRequest, actor) => {
  const body = await readJsonBody<unknown>(request);
  const input = createServiceSchema.parse(body);
  const service = await createService(actor, input);
  return ok(service, { status: 201 });
});
