# Guided Reading Path

## Step 1 — src/app/api/gateway/[routeKey]/route.ts
**Why read this:** This is the smallest entry point into the most important runtime path.
**What to look for:** The route is intentionally thin and delegates immediately to `executeGatewayRequest()`.
**What to trace:** It calls `src/services/gateway/gateway-execution-service.ts`, which then fans out into repositories and helper services.
**What a junior would likely miss:** The route should not accumulate gateway logic just because it is the HTTP entry point.

## Step 2 — src/services/gateway/gateway-execution-service.ts
**Why read this:** This file shows how a senior engineer composes a gateway pipeline without hiding the critical decisions.
**What to look for:** Route lookup, client auth, contract validation, rate limiting, caching, circuit checks, upstream proxying, and metrics logging all happen in one deliberate orchestration layer.
**What to trace:** It calls `src/repositories/gateway-route-repository.ts`, `src/repositories/gateway-client-repository.ts`, `src/services/gateway/rate-limit-service.ts`, `src/services/gateway/circuit-breaker-service.ts`, `src/services/gateway/load-balancer-service.ts`, and `src/repositories/gateway-metrics-repository.ts`.
**What a junior would likely miss:** Logging failures and rejections is part of the product, not optional observability garnish.

## Step 3 — src/services/gateway/rate-limit-service.ts
**Why read this:** It contains the most algorithmically interesting backend logic in the project.
**What to look for:** The difference between sliding-window weighting and token-bucket refill math, plus the explicit `CLIENT` vs `END_USER` subject key choice.
**What to trace:** It calls `src/repositories/rate-limit-counter-repository.ts` and is called from `src/services/gateway/gateway-execution-service.ts`.
**What a junior would likely miss:** A single shared counter would silently break the promise of per-client and per-end-user policies.

## Step 4 — src/services/gateway/circuit-breaker-service.ts
**Why read this:** This is the resilience state machine that decides when the gateway should stop calling a failing upstream.
**What to look for:** `assertCircuitAllowsRequest()`, `recordCircuitFailure()`, and `markHalfOpenProbe()` form a real lifecycle, not just a boolean switch.
**What to trace:** It calls `src/repositories/circuit-breaker-repository.ts` and is called by `src/services/gateway/gateway-execution-service.ts`.
**What a junior would likely miss:** Recovery logic matters as much as failure logic.

## Step 5 — src/lib/validation/gateway-contract.ts
**Why read this:** It shows where runtime request validation lives for configurable routes.
**What to look for:** The body/query/header checks all happen here before the proxy call.
**What to trace:** It is called by `src/services/gateway/gateway-execution-service.ts` and reuses the contract shape from `src/lib/validation/admin-route-schemas.ts`.
**What a junior would likely miss:** Query params and headers are part of the attack surface too.

## Step 6 — src/lib/middleware/with-admin-access.ts
**Why read this:** This is the reviewable authorization boundary for all admin APIs.
**What to look for:** Session lookup, capability check, and error normalization all happen before business logic.
**What to trace:** It calls `src/services/auth/auth-service.ts` and `src/lib/auth/permissions.ts`, and is used by `src/app/api/admin/services/route.ts`, `src/app/api/admin/routes/route.ts`, `src/app/api/admin/clients/route.ts`, and `src/app/api/admin/metrics/route.ts`.
**What a junior would likely miss:** Input parsing after auth is cheaper and safer than parsing first and rejecting later.

## Step 7 — src/services/auth/auth-service.ts
**Why read this:** It turns the raw session cookie into an application actor.
**What to look for:** `loginAdmin()` and `requireCurrentAdmin()` separate authentication from authorization.
**What to trace:** It calls `src/lib/auth/session.ts`, `src/lib/auth/password.ts`, and `src/lib/auth/access-scope.ts`.
**What a junior would likely miss:** Rebuilding access scope per request is a deliberate security choice.

## Step 8 — src/lib/auth/access-scope.ts
**Why read this:** This is where service-level data isolation is made explicit.
**What to look for:** `accessibleServiceIds` is either `null` for full access or a concrete allow-list for restricted roles.
**What to trace:** It calls `src/repositories/service-membership-repository.ts` and feeds repository filters in `src/repositories/upstream-service-repository.ts` and `src/repositories/gateway-route-repository.ts`.
**What a junior would likely miss:** An empty array and `null` have very different security meanings.

## Step 9 — src/repositories/upstream-service-repository.ts
**Why read this:** It demonstrates how access scope becomes a real query filter.
**What to look for:** `scopedServiceWhere()` is reused by list and detail queries instead of trusting the caller to remember the filter.
**What to trace:** It is called by `src/services/admin/upstream-service-service.ts` and `src/services/gateway/gateway-execution-service.ts`.
**What a junior would likely miss:** Repository-level scoping is what stops data leaks when new routes are added later.

## Step 10 — src/repositories/gateway-route-repository.ts
**Why read this:** This file separates admin-facing route reads from live gateway route lookup.
**What to look for:** `findGatewayRouteForExecution()` is intentionally narrower than `findAccessibleRouteById()`.
**What to trace:** It is called by `src/services/admin/gateway-route-service.ts` and `src/services/gateway/gateway-execution-service.ts`.
**What a junior would likely miss:** Hot-path queries should avoid admin-only joins and extra shape work.

## Step 11 — src/services/admin/gateway-route-service.ts
**Why read this:** This is the clearest example of service-layer state transition ownership.
**What to look for:** The `allowedTransitions` map and `transitionRouteStatus()` checks.
**What to trace:** It calls `src/repositories/gateway-route-repository.ts` and `src/repositories/upstream-service-repository.ts`, and is called by `src/app/api/admin/routes/route.ts` and `src/app/api/admin/routes/[routeId]/status/route.ts`.
**What a junior would likely miss:** UI controls are not a substitute for server-side lifecycle enforcement.

## Step 12 — prisma/schema.prisma
**Why read this:** The schema shows the real product model and the persistence hooks every layer depends on.
**What to look for:** The parent-child relationship from `UpstreamService` to `GatewayRoute`, the `GatewayClientRoute` entitlement join, and the mutable state models `RateLimitCounter` and `CircuitBreakerState`.
**What to trace:** This schema is used by all repositories in `src/repositories/*` and seeded by `prisma/seed.ts`.
**What a junior would likely miss:** Schema design choices lock in future operational pain or clarity.
