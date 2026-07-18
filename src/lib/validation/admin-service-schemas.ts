import { z } from "zod";

const upstreamNodeSchema = z.object({
  label: z.string().min(2).max(50),
  baseUrl: z.string().url(),
  weight: z.number().int().min(1).max(100).default(1),
  timeoutMs: z.number().int().min(500).max(10000).default(3000),
  isActive: z.boolean().default(true)
});

export const createServiceSchema = z.object({
  name: z.string().min(3).max(80),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  description: z.string().min(10).max(300),
  basePath: z.string().startsWith("/"),
  nodes: z.array(upstreamNodeSchema).min(1)
});

export const updateServiceSchema = createServiceSchema.partial().extend({
  healthStatus: z.enum(["HEALTHY", "DEGRADED", "UNHEALTHY"]).optional()
});
