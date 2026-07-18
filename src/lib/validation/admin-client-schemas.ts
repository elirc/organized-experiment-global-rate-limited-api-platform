import { z } from "zod";

export const createGatewayClientSchema = z.object({
  name: z.string().min(3).max(80),
  clientKey: z.string().regex(/^[a-z0-9-]+$/),
  ownerUserId: z.string().cuid(),
  allowedScopes: z.array(z.string().min(1)).min(1),
  routeIds: z.array(z.string().cuid()).min(1)
});
