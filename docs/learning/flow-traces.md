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
5. `src/repositories/gateway-metrics-repository.ts` — `createGatewayRequestLog()` records `SHORT_CIRCUITED` with `statusCode: 503`. The orchestrator always logs this path (`gateway-execution-service.ts:240-253`) and then rethrows (line 255).
6. Intended: `503`. Actual: the rethrown `AppError` escapes `route.ts` (un-awaited return at line 11), so the caller gets a generic 500. The log row still says 503.

## Flow: Metrics page refresh
1. `src/app/metrics/page.tsx` — server-renders initial metric data with `getMetrics(actor)`.
2. `src/components/metrics-table.tsx` — refresh button calls `metrics.refetch()`.
3. `src/hooks/use-admin-metrics.ts` — queries `GET /api/admin/metrics`.
4. `src/app/api/admin/metrics/route.ts` — wrapped in `withAdminAccess("metrics:read", ...)`.
5. `src/services/admin/metrics-service.ts` — `getMetrics()` checks `canViewMetrics()`.
6. `src/repositories/gateway-metrics-repository.ts` — `getMetricSnapshots()` aggregates request logs per route.
7. Returns route metric rows to the React Query cache.

## Flow: Gateway rate limiting, with line numbers and state
This expands the "hits rate limiting" trace above using the seeded `billing-list-invoices` route (`prisma/seed.ts:103-146`). That route has two policies: `client-default` (SLIDING_WINDOW, CLIENT, 120 per 60 s) and `end-user-burst` (TOKEN_BUCKET, END_USER, burst 10, 1/s).
1. `src/app/api/gateway/[routeKey]/route.ts:25-27` — `GET` → `handle()` → `executeGatewayRequest("billing-list-invoices", request)` at line 11.
2. `gateway-execution-service.ts:90` — `findGatewayRouteForExecution(routeKey, "GET")` returns the route with `policies`, `circuitBreaker`, `service`, and `clients` included (`gateway-route-repository.ts:142-151`).
3. `gateway-execution-service.ts:96-133` — headers `x-client-key: mobile-app` and `x-api-key: demo-mobile-secret` (seed lines 189-200) pass lookup and scrypt verification.
4. `gateway-execution-service.ts:135` — the client's scopes `["billing.read", "analytics.read"]` overlap the route's `["billing.read"]`.
5. `gateway-execution-service.ts:163-168` — the contract requires header `x-client-key` (seed line 116). It is present.
6. `gateway-execution-service.ts:189-193` → `rate-limit-service.ts:113-144` — `client-default` first: subject = client id. `evaluateSlidingWindow()` opens a transaction (line 30), reads the counter (line 33), computes the weighted count (line 48), and upserts (lines 52-61).
7. `rate-limit-service.ts:118-129` — `end-user-burst` second: subject = `x-end-user-id`, or `anonymous:<clientId>` when absent (line 107). `evaluateTokenBucket()` follows the same read/compute/upsert pattern (lines 71-92).
8. On the 11th same-second request with the same `x-end-user-id`, the bucket is empty. `enforceRateLimits()` returns `{ allowed: false, retryAfterSeconds: 1 }` (lines 130-135). `client-default` has already counted this request.
9. `gateway-execution-service.ts:195-222` — logs `RATE_LIMITED` and **returns** a 429 with `Retry-After: 1`. This is the one gateway rejection that reaches the client with its intended status.

## Flow: Breaker trips, waits, probes, and recovers
Setup: a route with `circuitFailureThreshold: 5` and every request to the upstream returning 503.
1. Requests 1-4: `proxyToUpstream()` returns status 503 (`gateway-execution-service.ts:309-315`). Line 317 sees `>= 500` and calls `recordCircuitFailure(route)` (line 318). `failureCount` becomes 1..4 and the state stays `CLOSED` (`circuit-breaker-service.ts:60-66`). The caller receives the upstream 503 body, because the response is returned (lines 342-345).
2. Request 5: `nextFailureCount = 5 >= 5`, so the breaker sets `OPEN` and `nextRetryAt = now + 30s` (`circuit-breaker-service.ts:61-71`).
3. Requests during the next 30 s: line 230 is false (retry time not reached). `assertCircuitAllowsRequest()` throws 503 (`circuit-breaker-service.ts:24-29`). The rejection is logged `SHORT_CIRCUITED` (lines 241-253) and surfaces as 500.
4. First request after 30 s: line 230 is true. `moveCircuitToHalfOpen()` writes `HALF_OPEN`, `halfOpenProbeUsed: false` (`circuit-breaker-service.ts:77-87`), and the in-memory route object is patched (lines 231-233). The assert passes. `consumeHalfOpenProbe()` writes `halfOpenProbeUsed: true` (lines 258-261).
5a. Probe succeeds (< 500): `recordCircuitSuccess()` writes `CLOSED` and `failureCount: 0` (`circuit-breaker-service.ts:37-49`).
5b. Probe fails: `recordCircuitFailure()` sees `state === "HALF_OPEN"` and reopens immediately (`circuit-breaker-service.ts:62`), with a fresh `nextRetryAt`.
5c. Probe exits early (no active nodes, or a cache hit): neither recorder runs. The row stays `HALF_OPEN` + `halfOpenProbeUsed: true`, and every subsequent request is short-circuited by `circuit-breaker-service.ts:32-34` with no expiry.
Concurrency note: if two requests reach step 4 at the same time, both see the stale `OPEN` row, both write `HALF_OPEN`, both pass the assert, and both are sent upstream as probes.

## Flow: Cache hit
1. Steps 1-11 of the hot path run: route, auth, scope, contract, **rate limit**, breaker (see `docs/architecture/request-lifecycle.md`).
2. `gateway-execution-service.ts:263-273` — nodes are listed and the round-robin cursor advances, even though no upstream call follows.
3. `gateway-execution-service.ts:275-278` — the key is built only when there is a client, `cacheTtlSeconds` is set, and the method is in `cacheMethods`.
4. `cache-service.ts:22-35` — returns the payload if `expiresAt > Date.now()`. Otherwise it deletes the entry and returns null.
5. `gateway-execution-service.ts:284-302` — logs `SUCCESS` with `cacheHit: true` and an `upstreamUrl` that was not contacted. It returns the cached status, headers, and body.
6. Not run: `recordCircuitSuccess()`. If this request was a half-open probe, the breaker is now stuck (see above).

## Flow: Malformed JSON body on a POST route
1. `gateway-execution-service.ts:153` — `request.text()` is read for every method except GET and DELETE.
2. `gateway-execution-service.ts:156-161` — `JSON.parse` fails and throws `AppError(400, "Gateway request body must be valid JSON")`.
3. No `logGatewayOutcome()` call precedes the throw, so this failure is invisible in `GatewayRequestLog` and in every metric derived from it.
4. `route.ts:11` — the rejection escapes and the client sees 500.

## Flow: Issue a gateway client (one-time API key)
1. `src/components/forms/client-create-form.tsx` — submits `ownerUserId`, `routeIds`, scopes, name, and key.
2. `src/app/api/admin/clients/route.ts:14-19` — `withAdminAccess("clients:write", ...)` (only PLATFORM_ADMIN has it, `permissions.ts:14-22`). Then `createGatewayClientSchema.parse()` (`admin-client-schemas.ts:3-9`).
3. `gateway-client-service.ts:45-61` — re-checks the capability, verifies that the owner exists, and verifies that every route is in the actor's scope.
4. `gateway-client-service.ts:63-70` — generates the key, then hashes it inside a transaction via `createGatewayClient()` (`gateway-client-repository.ts:63-91`, nested `GatewayClientRoute` creates).
5. Returns `201` with `{ client, plainTextApiKey }`. The plaintext is not stored anywhere. Note that `client` is the full created row, so the response body also contains `apiKeyHash` (`gateway-client-repository.ts:74-90` returns the row with `include: { routes: true }`).
6. Not validated: whether `allowedScopes` relate to the selected routes. A client can be issued scopes that match none of its routes, which causes 403 on every call (step 4 of the hot path).
