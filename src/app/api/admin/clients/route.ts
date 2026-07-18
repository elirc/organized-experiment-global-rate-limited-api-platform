import { NextRequest } from "next/server";

import { ok } from "@/lib/http/api-response";
import { withAdminAccess } from "@/lib/middleware/with-admin-access";
import { readJsonBody } from "@/lib/http/request";
import { createGatewayClientSchema } from "@/lib/validation/admin-client-schemas";
import { issueGatewayClient, listClients } from "@/services/admin/gateway-client-service";

export const GET = withAdminAccess("clients:read", async (_request, actor) => {
  const clients = await listClients(actor);
  return ok(clients);
});

export const POST = withAdminAccess("clients:write", async (request: NextRequest, actor) => {
  const body = await readJsonBody<unknown>(request);
  const input = createGatewayClientSchema.parse(body);
  const result = await issueGatewayClient(actor, input);
  return ok(result, { status: 201 });
});
