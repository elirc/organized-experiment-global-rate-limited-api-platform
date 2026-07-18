/**
 * What this file does:
 * Creates and lists gateway clients, including one-time API key issuance and route entitlement checks.
 * What calls it:
 * src/app/api/admin/clients/route.ts.
 * What it calls:
 * src/repositories/gateway-client-repository.ts, src/repositories/user-repository.ts,
 * src/repositories/gateway-route-repository.ts, and src/lib/auth/password.ts.
 * One thing a junior engineer would likely get wrong:
 * Storing API keys in plaintext instead of returning them once and keeping only a hash.
 */
import { randomBytes } from "node:crypto";

import { canManageClients } from "@/lib/auth/permissions";
import { hashPassword } from "@/lib/auth/password";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  createGatewayClient,
  listAccessibleClients
} from "@/repositories/gateway-client-repository";
import { findAccessibleRouteById } from "@/repositories/gateway-route-repository";
import { findUserById } from "@/repositories/user-repository";

import type { AdminActor } from "../auth/auth-service";

function generatePlainTextApiKey() {
  return `gway_${randomBytes(24).toString("hex")}`;
}

export async function listClients(actor: AdminActor) {
  return listAccessibleClients(actor);
}

export async function issueGatewayClient(
  actor: AdminActor,
  input: {
    name: string;
    clientKey: string;
    ownerUserId: string;
    allowedScopes: string[];
    routeIds: string[];
  }
) {
  if (!canManageClients(actor.role)) {
    throw new AppError(403, "You do not have permission to create clients");
  }

  const owner = await findUserById(input.ownerUserId);

  if (!owner) {
    throw new AppError(404, "Owner user not found");
  }

  for (const routeId of input.routeIds) {
    const route = await findAccessibleRouteById(actor, routeId);

    if (!route) {
      throw new AppError(404, `Route ${routeId} is outside your access scope`);
    }
  }

  const plainTextApiKey = generatePlainTextApiKey();

  const client = await prisma.$transaction(async (tx) => {
    return createGatewayClient(tx, {
      ...input,
      apiKeyHash: hashPassword(plainTextApiKey)
    });
  });

  return {
    client,
    plainTextApiKey
  };
}
