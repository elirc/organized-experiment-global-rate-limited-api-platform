/**
 * What this file does:
 * Orchestrates the full gateway request pipeline: route lookup, client auth, validation, rate limiting,
 * cache lookup, circuit breaker checks, load balancing, upstream proxying, and metrics recording.
 * What calls it:
 * src/app/api/gateway/[routeKey]/route.ts.
 * What it calls:
 * Repository lookups plus the gateway helper services in this folder.
 * One thing a junior engineer would likely get wrong:
 * Treating this like a thin controller and scattering the real gateway decisions into route files and utilities.
 */
import { HttpMethod, RequestOutcome } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";

import { verifyPassword } from "@/lib/auth/password";
import { AppError } from "@/lib/errors";
import { getRequestBytes } from "@/lib/http/request";
import { validateGatewayContract } from "@/lib/validation/gateway-contract";
import { findGatewayClientForAuth } from "@/repositories/gateway-client-repository";
import { createGatewayRequestLog } from "@/repositories/gateway-metrics-repository";
import { findGatewayRouteForExecution } from "@/repositories/gateway-route-repository";
import { listActiveNodesForService } from "@/repositories/upstream-service-repository";

import { getCachedResponse, setCachedResponse } from "./cache-service";
import {
  assertCircuitAllowsRequest,
  consumeHalfOpenProbe,
  moveCircuitToHalfOpen,
  recordCircuitFailure,
  recordCircuitSuccess
} from "./circuit-breaker-service";
import { selectRoundRobinNode } from "./load-balancer-service";
import { enforceRateLimits } from "./rate-limit-service";
import { proxyToUpstream } from "./upstream-proxy-service";

function normalizeHeaders(request: NextRequest) {
  const output: Record<string, string> = {};

  request.headers.forEach((value, key) => {
    output[key] = value;
  });

  return output;
}

function buildCacheKey(routeKey: string, request: NextRequest, clientId: string) {
  return `${routeKey}:${request.method}:${clientId}:${request.nextUrl.pathname}:${request.nextUrl.search}`;
}

function buildUpstreamUrl(baseUrl: string, basePath: string, pathTemplate: string, request: NextRequest) {
  const path = `${basePath}${pathTemplate}`.replace(/\/{2,}/g, "/");
  const url = new URL(path, baseUrl);
  url.search = request.nextUrl.search;
  return url.toString();
}

async function logGatewayOutcome(input: {
  routeId: string;
  clientId?: string;
  endUserKey?: string | null;
  method: HttpMethod;
  path: string;
  upstreamUrl?: string;
  statusCode: number;
  latencyMs: number;
  outcome: RequestOutcome;
  cacheHit: boolean;
  requestSizeBytes: number;
  responseSizeBytes: number;
}) {
  await createGatewayRequestLog({
    routeId: input.routeId,
    clientId: input.clientId,
    endUserKey: input.endUserKey ?? undefined,
    method: input.method,
    path: input.path,
    upstreamUrl: input.upstreamUrl,
    statusCode: input.statusCode,
    latencyMs: input.latencyMs,
    outcome: input.outcome,
    cacheHit: input.cacheHit,
    requestSizeBytes: input.requestSizeBytes,
    responseSizeBytes: input.responseSizeBytes
  });
}

export async function executeGatewayRequest(routeKey: string, request: NextRequest) {
  const startedAt = Date.now();
  const method = request.method as HttpMethod;
  const route = await findGatewayRouteForExecution(routeKey, method);

  if (!route) {
    throw new AppError(404, "Gateway route not found");
  }

  const clientKey = request.headers.get("x-client-key");
  const apiKey = request.headers.get("x-api-key");

  if (route.requiresAuth && (!clientKey || !apiKey)) {
    await logGatewayOutcome({
      routeId: route.id,
      method,
      path: request.nextUrl.pathname,
      statusCode: 401,
      latencyMs: Date.now() - startedAt,
      outcome: "UNAUTHORIZED",
      cacheHit: false,
      requestSizeBytes: getRequestBytes(request),
      responseSizeBytes: 0
    });

    throw new AppError(401, "Missing gateway credentials");
  }

  const client = route.requiresAuth
    ? await findGatewayClientForAuth(clientKey!, route.id)
    : null;

  if (route.requiresAuth && (!client || !verifyPassword(apiKey!, client.apiKeyHash))) {
    await logGatewayOutcome({
      routeId: route.id,
      method,
      path: request.nextUrl.pathname,
      statusCode: 401,
      latencyMs: Date.now() - startedAt,
      outcome: "UNAUTHORIZED",
      cacheHit: false,
      requestSizeBytes: getRequestBytes(request),
      responseSizeBytes: 0
    });

    throw new AppError(401, "Invalid gateway credentials");
  }

  if (client && !route.allowedScopes.some((scope) => client.allowedScopes.includes(scope))) {
    await logGatewayOutcome({
      routeId: route.id,
      clientId: client.id,
      endUserKey: request.headers.get("x-end-user-id"),
      method,
      path: request.nextUrl.pathname,
      statusCode: 403,
      latencyMs: Date.now() - startedAt,
      outcome: "UNAUTHORIZED",
      cacheHit: false,
      requestSizeBytes: getRequestBytes(request),
      responseSizeBytes: 0
    });

    throw new AppError(403, "Client lacks one of the route scopes");
  }

  const bodyText = ["GET", "DELETE"].includes(request.method) ? null : await request.text();
  let bodyJson: Record<string, string | number | boolean> = {};

  if (bodyText) {
    try {
      bodyJson = (JSON.parse(bodyText) as Record<string, string | number | boolean>) ?? {};
    } catch {
      throw new AppError(400, "Gateway request body must be valid JSON");
    }
  }
  const validationError = validateGatewayContract({
    contract: route.requestSchema,
    body: bodyJson,
    query: Object.fromEntries(request.nextUrl.searchParams.entries()),
    headers: normalizeHeaders(request)
  });

  if (validationError) {
    await logGatewayOutcome({
      routeId: route.id,
      clientId: client?.id,
      endUserKey: request.headers.get("x-end-user-id"),
      method,
      path: request.nextUrl.pathname,
      statusCode: 400,
      latencyMs: Date.now() - startedAt,
      outcome: "VALIDATION_FAILED",
      cacheHit: false,
      requestSizeBytes: getRequestBytes(request),
      responseSizeBytes: validationError.length
    });

    throw new AppError(400, validationError);
  }

  if (client) {
    const rateLimitResult = await enforceRateLimits({
      clientId: client.id,
      endUserKey: request.headers.get("x-end-user-id"),
      policies: route.policies
    });

    if (!rateLimitResult.allowed) {
      await logGatewayOutcome({
        routeId: route.id,
        clientId: client.id,
        endUserKey: request.headers.get("x-end-user-id"),
        method,
        path: request.nextUrl.pathname,
        statusCode: 429,
        latencyMs: Date.now() - startedAt,
        outcome: "RATE_LIMITED",
        cacheHit: false,
        requestSizeBytes: getRequestBytes(request),
        responseSizeBytes: 0
      });

      return NextResponse.json(
        {
          error: {
            message: "Rate limit exceeded"
          }
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateLimitResult.retryAfterSeconds)
          }
        }
      );
    }
  }

  if (!route.circuitBreaker) {
    throw new AppError(500, "Circuit breaker state missing for route");
  }

  if (route.circuitBreaker.state === "OPEN" && (route.circuitBreaker.nextRetryAt?.getTime() ?? 0) <= Date.now()) {
    await moveCircuitToHalfOpen(route.id);
    route.circuitBreaker.state = "HALF_OPEN";
    route.circuitBreaker.halfOpenProbeUsed = false;
  }

  try {
    assertCircuitAllowsRequest({
      breaker: route.circuitBreaker
    });
  } catch (error) {
    await logGatewayOutcome({
      routeId: route.id,
      clientId: client?.id,
      endUserKey: request.headers.get("x-end-user-id"),
      method,
      path: request.nextUrl.pathname,
      statusCode: 503,
      latencyMs: Date.now() - startedAt,
      outcome: "SHORT_CIRCUITED",
      cacheHit: false,
      requestSizeBytes: getRequestBytes(request),
      responseSizeBytes: 0
    });

    throw error;
  }

  if (route.circuitBreaker.state === "HALF_OPEN" && !route.circuitBreaker.halfOpenProbeUsed) {
    await consumeHalfOpenProbe(route.id);
    route.circuitBreaker.halfOpenProbeUsed = true;
  }

  const activeNodes = await listActiveNodesForService(route.serviceId);

  if (activeNodes.length === 0) {
    throw new AppError(503, "No active upstream nodes configured");
  }

  const selectedNode = selectRoundRobinNode(route.serviceId, activeNodes);

  if (!selectedNode) {
    throw new AppError(503, "Unable to select an upstream node");
  }

  const cacheKey =
    client && route.cacheTtlSeconds && route.cacheMethods.includes(request.method)
      ? buildCacheKey(route.routeKey, request, client.id)
      : null;

  if (cacheKey) {
    const cachedResponse = getCachedResponse(cacheKey);

    if (cachedResponse) {
      await logGatewayOutcome({
        routeId: route.id,
        clientId: client?.id,
        endUserKey: request.headers.get("x-end-user-id"),
        method,
        path: request.nextUrl.pathname,
        upstreamUrl: buildUpstreamUrl(selectedNode.baseUrl, route.service.basePath, route.pathTemplate, request),
        statusCode: cachedResponse.status,
        latencyMs: Date.now() - startedAt,
        outcome: "SUCCESS",
        cacheHit: true,
        requestSizeBytes: getRequestBytes(request),
        responseSizeBytes: cachedResponse.body.length
      });

      return new NextResponse(cachedResponse.body, {
        status: cachedResponse.status,
        headers: cachedResponse.headers
      });
    }
  }

  const upstreamUrl = buildUpstreamUrl(selectedNode.baseUrl, route.service.basePath, route.pathTemplate, request);

  try {
    const upstreamResponse = await proxyToUpstream({
      targetUrl: upstreamUrl,
      method,
      headers: request.headers,
      bodyText,
      timeoutMs: selectedNode.timeoutMs
    });

    if (upstreamResponse.status >= 500) {
      await recordCircuitFailure(route);
    } else {
      await recordCircuitSuccess(route);
    }

    if (cacheKey && route.cacheTtlSeconds && upstreamResponse.status < 500) {
      setCachedResponse(cacheKey, upstreamResponse, route.cacheTtlSeconds);
    }

    await logGatewayOutcome({
      routeId: route.id,
      clientId: client?.id,
      endUserKey: request.headers.get("x-end-user-id"),
      method,
      path: request.nextUrl.pathname,
      upstreamUrl,
      statusCode: upstreamResponse.status,
      latencyMs: Date.now() - startedAt,
      outcome: upstreamResponse.status >= 500 ? "UPSTREAM_ERROR" : "SUCCESS",
      cacheHit: false,
      requestSizeBytes: getRequestBytes(request),
      responseSizeBytes: upstreamResponse.body.length
    });

    return new NextResponse(upstreamResponse.body, {
      status: upstreamResponse.status,
      headers: upstreamResponse.headers
    });
  } catch (error) {
    await recordCircuitFailure(route);
    await logGatewayOutcome({
      routeId: route.id,
      clientId: client?.id,
      endUserKey: request.headers.get("x-end-user-id"),
      method,
      path: request.nextUrl.pathname,
      upstreamUrl,
      statusCode: 502,
      latencyMs: Date.now() - startedAt,
      outcome: "UPSTREAM_ERROR",
      cacheHit: false,
      requestSizeBytes: getRequestBytes(request),
      responseSizeBytes: 0
    });

    throw new AppError(502, "Upstream request failed", error instanceof Error ? error.message : error);
  }
}
