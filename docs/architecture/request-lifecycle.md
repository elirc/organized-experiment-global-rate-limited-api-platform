# Request Lifecycle

Request: Admin creates an upstream service
1. `src/app/api/admin/services/route.ts` — `POST` parses JSON and validates it with `createServiceSchema`.
2. `src/lib/middleware/with-admin-access.ts` — `withAdminAccess("services:write", ...)` verifies session and role capability.
3. `src/services/auth/auth-service.ts` — `requireCurrentAdmin()` rebuilds the actor and service scope from the signed cookie.
4. `src/services/admin/upstream-service-service.ts` — `createService()` applies the write permission rule and opens a transaction.
5. `src/repositories/upstream-service-repository.ts` — `createUpstreamService()` writes the service row and nested upstream nodes.
6. Returns `201` with the created service and node payload.

Request: Gateway client calls a live route
1. `src/app/api/gateway/[routeKey]/route.ts` — the method handler forwards the request to `executeGatewayRequest()`.
2. `src/services/gateway/gateway-execution-service.ts` — `findGatewayRouteForExecution()` loads the route, policies, circuit breaker, and entitled clients.
3. `src/repositories/gateway-client-repository.ts` — `findGatewayClientForAuth()` confirms the client is active and entitled to the route.
4. `src/services/gateway/gateway-execution-service.ts` — `verifyPassword()` checks the API key hash, `validateGatewayContract()` enforces the request contract, and `enforceRateLimits()` evaluates policy counters.
5. `src/services/gateway/circuit-breaker-service.ts` — `assertCircuitAllowsRequest()` blocks if the route is still open-circuited.
6. `src/repositories/upstream-service-repository.ts` — `listActiveNodesForService()` returns active nodes for load balancing.
7. `src/services/gateway/load-balancer-service.ts` — `selectRoundRobinNode()` chooses the next upstream node.
8. `src/services/gateway/upstream-proxy-service.ts` — `proxyToUpstream()` issues the outbound fetch with timeout protection.
9. `src/services/gateway/circuit-breaker-service.ts` — `recordCircuitSuccess()` or `recordCircuitFailure()` updates resilience state from the outcome.
10. `src/repositories/gateway-metrics-repository.ts` — `createGatewayRequestLog()` appends an operational log entry.
11. Returns upstream status with upstream body and headers.

Request: Analyst tries to create a service and is rejected
1. `src/app/api/admin/services/route.ts` — the `POST` handler is wrapped in `withAdminAccess("services:write", ...)`.
2. `src/lib/middleware/with-admin-access.ts` — `requireCurrentAdmin()` loads the analyst session.
3. `src/lib/auth/permissions.ts` — `roleHasCapability("ANALYST", "services:write")` returns false.
4. `src/lib/middleware/with-admin-access.ts` — the middleware returns the rejection response without calling `createService()`.
5. Returns `403` with `{ error: { message } }`.

Request: Gateway request is rejected at the validation boundary
1. `src/app/api/gateway/[routeKey]/route.ts` — forwards the request to `executeGatewayRequest()`.
2. `src/services/gateway/gateway-execution-service.ts` — authenticates the client and reads the request body.
3. `src/lib/validation/gateway-contract.ts` — `validateGatewayContract()` checks configured body/query/header requirements.
4. `src/services/gateway/gateway-execution-service.ts` — `logGatewayOutcome()` records a `VALIDATION_FAILED` request log.
5. Returns `400` with the validation error message.
