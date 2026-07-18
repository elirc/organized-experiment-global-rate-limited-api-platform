import { GatewayRouteStatus, HealthStatus, HttpMethod, RateLimitAlgorithm, RateLimitScope, UserRole } from "@prisma/client";

export type AdminUserSummary = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
};

export type ServiceListItem = {
  id: string;
  name: string;
  slug: string;
  description: string;
  basePath: string;
  healthStatus: HealthStatus;
  nodeCount: number;
  routeCount: number;
};

export type RouteListItem = {
  id: string;
  name: string;
  routeKey: string;
  status: GatewayRouteStatus;
  method: HttpMethod;
  serviceName: string;
  cacheTtlSeconds: number | null;
  policyCount: number;
};

export type ClientListItem = {
  id: string;
  name: string;
  clientKey: string;
  status: string;
  ownerName: string;
  routeCount: number;
};

export type DashboardSnapshot = {
  serviceCount: number;
  activeRouteCount: number;
  activeClientCount: number;
  requestsLastHour: number;
  rateLimitedRequestsLastHour: number;
  avgLatencyMs: number;
  errorRate: number;
  recentAlerts: Array<{
    routeKey: string;
    serviceName: string;
    state: string;
    failureCount: number;
  }>;
};

export type MetricSnapshot = {
  routeKey: string;
  serviceName: string;
  successRate: number;
  avgLatencyMs: number;
  requestCount: number;
  rateLimitedCount: number;
};

export type PolicySummary = {
  name: string;
  algorithm: RateLimitAlgorithm;
  scope: RateLimitScope;
  maxRequests: number;
  windowSeconds: number;
  refillRatePerSec?: number | null;
  burstCapacity?: number | null;
};
