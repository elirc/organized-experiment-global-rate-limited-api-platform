import { z } from "zod";

const contractFieldSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["string", "number", "boolean"]),
  required: z.boolean().default(true)
});

export const routeContractSchema = z.object({
  body: z.array(contractFieldSchema).default([]),
  query: z.array(contractFieldSchema).default([]),
  headers: z.array(contractFieldSchema).default([])
});

export const createRouteSchema = z.object({
  serviceId: z.string().cuid(),
  name: z.string().min(3).max(80),
  routeKey: z.string().regex(/^[a-z0-9-]+$/),
  pathTemplate: z.string().startsWith("/"),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  requiresAuth: z.boolean(),
  allowedScopes: z.array(z.string().min(1)).min(1),
  requestSchema: routeContractSchema,
  cacheTtlSeconds: z.number().int().min(5).max(3600).nullable(),
  cacheMethods: z.array(z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"])).default(["GET"]),
  circuitFailureThreshold: z.number().int().min(1).max(20).default(5),
  circuitRecoveryWindowSec: z.number().int().min(5).max(600).default(30),
  policies: z
    .array(
      z.object({
        name: z.string().min(2).max(50),
        algorithm: z.enum(["TOKEN_BUCKET", "SLIDING_WINDOW"]),
        scope: z.enum(["CLIENT", "END_USER"]),
        maxRequests: z.number().int().min(1),
        windowSeconds: z.number().int().min(1),
        refillRatePerSec: z.number().positive().nullable(),
        burstCapacity: z.number().int().positive().nullable()
      })
    )
    .min(1)
});

export const routeStatusTransitionSchema = z.object({
  status: z.enum(["DRAFT", "ACTIVE", "PAUSED", "DEGRADED"])
});
