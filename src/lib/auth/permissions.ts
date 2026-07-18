/**
 * What this file does:
 * Centralizes platform role checks and service-level access rules so authorization stays reviewable.
 * What calls it:
 * src/lib/middleware/with-admin-access.ts, src/services/admin/*.ts, and tests.
 * What it calls:
 * Only local types and simple set logic.
 * One thing a junior engineer would likely get wrong:
 * Scattering role checks into route handlers, which makes the effective permission model impossible to audit.
 */
import { UserRole } from "@prisma/client";

export const ROLE_CAPABILITIES: Record<UserRole, string[]> = {
  PLATFORM_ADMIN: [
    "services:read",
    "services:write",
    "routes:read",
    "routes:write",
    "clients:read",
    "clients:write",
    "metrics:read"
  ],
  OPERATIONS_ENGINEER: [
    "services:read",
    "services:write",
    "routes:read",
    "routes:write",
    "clients:read",
    "metrics:read"
  ],
  ANALYST: ["services:read", "routes:read", "clients:read", "metrics:read"]
};

export type Capability = (typeof ROLE_CAPABILITIES)[UserRole][number];

export function roleHasCapability(role: UserRole, capability: Capability) {
  return ROLE_CAPABILITIES[role].includes(capability);
}

export function canManageService(role: UserRole) {
  return roleHasCapability(role, "services:write");
}

export function canManageRoutes(role: UserRole) {
  return roleHasCapability(role, "routes:write");
}

export function canViewMetrics(role: UserRole) {
  return roleHasCapability(role, "metrics:read");
}

export function canManageClients(role: UserRole) {
  return roleHasCapability(role, "clients:write");
}
