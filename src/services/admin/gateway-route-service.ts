/**
 * What this file does:
 * Owns route lifecycle rules, route creation, and guarded status transitions.
 * What calls it:
 * src/app/api/admin/routes/route.ts and src/app/api/admin/routes/[routeId]/status/route.ts.
 * What it calls:
 * src/repositories/gateway-route-repository.ts and src/repositories/upstream-service-repository.ts.
 * One thing a junior engineer would likely get wrong:
 * Allowing arbitrary status writes from the UI instead of modeling legal transitions explicitly in the service layer.
 */
import { GatewayRouteStatus } from "@prisma/client";

import { canManageRoutes } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  createGatewayRoute,
  findAccessibleRouteById,
  listAccessibleRoutes,
  updateGatewayRouteStatus
} from "@/repositories/gateway-route-repository";
import { findAccessibleServiceById } from "@/repositories/upstream-service-repository";
import type { PolicySummary } from "@/types/admin";

import type { AdminActor } from "../auth/auth-service";

const allowedTransitions: Record<GatewayRouteStatus, GatewayRouteStatus[]> = {
  DRAFT: ["ACTIVE", "PAUSED"],
  ACTIVE: ["PAUSED", "DEGRADED"],
  PAUSED: ["ACTIVE"],
  DEGRADED: ["ACTIVE", "PAUSED"]
};

export async function listRoutes(actor: AdminActor) {
  return listAccessibleRoutes(actor);
}

export async function createRoute(
  actor: AdminActor,
  input: {
    serviceId: string;
    name: string;
    routeKey: string;
    pathTemplate: string;
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    requiresAuth: boolean;
    allowedScopes: string[];
    requestSchema: unknown;
    cacheTtlSeconds: number | null;
    cacheMethods: string[];
    circuitFailureThreshold: number;
    circuitRecoveryWindowSec: number;
    policies: PolicySummary[];
  }
) {
  if (!canManageRoutes(actor.role)) {
    throw new AppError(403, "You do not have permission to create routes");
  }

  const service = await findAccessibleServiceById(actor, input.serviceId);

  if (!service) {
    throw new AppError(404, "Service not found in your access scope");
  }

  if (service.nodes.length === 0) {
    throw new AppError(400, "Routes require at least one upstream node on the service");
  }

  return prisma.$transaction(async (tx) => {
    return createGatewayRoute(tx, input);
  });
}

export async function transitionRouteStatus(
  actor: AdminActor,
  routeId: string,
  nextStatus: GatewayRouteStatus
) {
  if (!canManageRoutes(actor.role)) {
    throw new AppError(403, "You do not have permission to change route status");
  }

  const route = await findAccessibleRouteById(actor, routeId);

  if (!route) {
    throw new AppError(404, "Route not found");
  }

  const legalTargets = allowedTransitions[route.status];

  if (!legalTargets.includes(nextStatus)) {
    throw new AppError(409, `Route cannot move from ${route.status} to ${nextStatus}`);
  }

  if (nextStatus === "ACTIVE" && route.policies.length === 0) {
    throw new AppError(400, "Active routes must keep at least one rate-limit policy");
  }

  // ⚠️ SENIOR NOTE: This is where state-transition invariants belong.
  // If the UI enforces them instead, concurrent or scripted writes can still corrupt state.
  return prisma.$transaction(async (tx) => {
    return updateGatewayRouteStatus(tx, routeId, nextStatus);
  });
}
