# Flow Traces

## Flow: Admin login
1. `src/components/forms/login-form.tsx` — submit handler calls `fetchJson("/api/auth/login")`.
2. `src/app/api/auth/login/route.ts` — `POST()` parses JSON and calls `loginSchema.parse()`.
3. `src/services/auth/auth-service.ts` — `loginAdmin()` loads the user with `findUserByEmail()` and verifies the password.
4. `src/lib/auth/session.ts` — `createSessionCookie()` signs and stores the session cookie.
5. Returns the admin user payload.

## Flow: Create upstream service
1. `src/components/forms/service-create-form.tsx` — submit handler calls `useCreateService().mutateAsync()`.
2. `src/hooks/use-create-service.ts` — posts to `POST /api/admin/services`.
3. `src/app/api/admin/services/route.ts` — `POST` reads JSON and calls `createServiceSchema.parse()`.
4. `src/lib/middleware/with-admin-access.ts` — `withAdminAccess("services:write", ...)` verifies session and capability.
5. `src/services/auth/auth-service.ts` — `requireCurrentAdmin()` rebuilds the actor and service scope.
6. `src/services/admin/upstream-service-service.ts` — `createService()` checks `canManageService()` and opens a transaction.
7. `src/repositories/upstream-service-repository.ts` — `createUpstreamService()` writes the service and nested nodes.
8. Returns the created service.

## Flow: Invalid route status transition rejected
1. `src/components/forms/route-status-control.tsx` — button click calls `useTransitionRoute(routeId).mutate(status)`.
2. `src/hooks/use-transition-route.ts` — posts to `POST /api/admin/routes/[routeId]/status`.
3. `src/app/api/admin/routes/[routeId]/status/route.ts` — parses `routeStatusTransitionSchema`.
4. `src/lib/middleware/with-admin-access.ts` — verifies session and `routes:write` capability.
5. `src/services/admin/gateway-route-service.ts` — `transitionRouteStatus()` loads the route with `findAccessibleRouteById()`.
6. `src/services/admin/gateway-route-service.ts` — `allowedTransitions[route.status]` is checked and rejects illegal targets.
7. Returns `409` with the transition error.

## Flow: Analyst blocked from service creation
1. `src/hooks/use-create-service.ts` — posts to `POST /api/admin/services`.
2. `src/app/api/admin/services/route.ts` — wrapped in `withAdminAccess("services:write", ...)`.
3. `src/lib/middleware/with-admin-access.ts` — `requireCurrentAdmin()` resolves the session actor.
4. `src/lib/auth/permissions.ts` — `roleHasCapability("ANALYST", "services:write")` returns false.
5. `src/lib/middleware/with-admin-access.ts` — returns the rejection response without calling `createService()`.
6. Returns `403`.

## Flow: Gateway request hits rate limiting
1. `src/app/api/gateway/[routeKey]/route.ts` — forwards the request to `executeGatewayRequest(routeKey, request)`.
2. `src/services/gateway/gateway-execution-service.ts` — `findGatewayRouteForExecution()` loads the route and policies.
3. `src/repositories/gateway-client-repository.ts` — `findGatewayClientForAuth()` confirms route entitlement.
4. `src/services/gateway/gateway-execution-service.ts` — `verifyPassword()` checks the API key hash.
5. `src/lib/validation/gateway-contract.ts` — `validateGatewayContract()` validates configured request fields.
6. `src/services/gateway/rate-limit-service.ts` — `enforceRateLimits()` evaluates the route’s policies.
7. `src/repositories/rate-limit-counter-repository.ts` — `findCounterByPolicyAndSubject()` and `upsertCounter()` read/write algorithm state.
8. `src/services/gateway/gateway-execution-service.ts` — `logGatewayOutcome()` records `RATE_LIMITED`.
9. Returns `429` with `Retry-After`.

## Flow: Gateway request short-circuited by open breaker
1. `src/app/api/gateway/[routeKey]/route.ts` — forwards to `executeGatewayRequest()`.
2. `src/services/gateway/gateway-execution-service.ts` — loads the route and attached `circuitBreaker`.
3. `src/services/gateway/circuit-breaker-service.ts` — `assertCircuitAllowsRequest()` inspects `state` and `nextRetryAt`.
4. `src/services/gateway/gateway-execution-service.ts` — aborts before node selection or upstream fetch.
5. `src/repositories/gateway-metrics-repository.ts` — `createGatewayRequestLog()` captures the rejection path if the caller logged it.
6. Returns `503`.

## Flow: Metrics page refresh
1. `src/app/metrics/page.tsx` — server-renders initial metric data with `getMetrics(actor)`.
2. `src/components/metrics-table.tsx` — refresh button calls `metrics.refetch()`.
3. `src/hooks/use-admin-metrics.ts` — queries `GET /api/admin/metrics`.
4. `src/app/api/admin/metrics/route.ts` — wrapped in `withAdminAccess("metrics:read", ...)`.
5. `src/services/admin/metrics-service.ts` — `getMetrics()` checks `canViewMetrics()`.
6. `src/repositories/gateway-metrics-repository.ts` — `getMetricSnapshots()` aggregates request logs per route.
7. Returns route metric rows to the React Query cache.
