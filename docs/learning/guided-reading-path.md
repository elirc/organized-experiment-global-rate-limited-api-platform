# Guided Reading Path

## Step 1 — src/app/api/gateway/[routeKey]/route.ts
**Why read this:** This is the smallest entry point into the most important runtime path.
**What to look for:** The route is intentionally thin and delegates immediately to `executeGatewayRequest()`.
**What to trace:** It calls `src/services/gateway/gateway-execution-service.ts`, which then fans out into repositories and helper services.
**What a junior would likely miss:** The route should not accumulate gateway logic just because it is the HTTP entry point.
**What a reviewer should also catch:** Line 11 is `return executeGatewayRequest(routeKey, request);` with no `await`. Because of that, the `catch` block at lines 12-22 never handles gateway errors, and every thrown `AppError` reaches the client as a generic 500. Compare `src/lib/middleware/with-admin-access.ts:30`.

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
**What to look for:** `assertCircuitAllowsRequest()`, `recordCircuitSuccess()`, `recordCircuitFailure()`, `moveCircuitToHalfOpen()`, and `consumeHalfOpenProbe()` form a real lifecycle, not just a boolean switch. (`markHalfOpenProbe()`, named in an earlier version, does not exist.) The OPEN → HALF_OPEN decision itself is made in the orchestrator at `gateway-execution-service.ts:230-234`, not in this file.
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
**What to look for:** Compare `findGatewayRouteForExecution()` (lines 133-153) with `findAccessibleRouteById()` (lines 61-74). Correction: an earlier version called the hot-path query "intentionally narrower". It is not. Both include `service`, `policies`, and `circuitBreaker`. The hot-path query additionally loads every entitled client row through `clients: { include: { client: true } }` (lines 146-150), including each client's `apiKeyHash`. The gateway never reads that relation: auth uses a separate `findGatewayClientForAuth()` query at `gateway-execution-service.ts:116`. The query's real distinguishing feature is the `status in [ACTIVE, DEGRADED]` filter (lines 138-140), and it has no scope filter.
**What to trace:** It is called by `src/services/admin/gateway-route-service.ts` and `src/services/gateway/gateway-execution-service.ts`.
**What a junior would likely miss:** Hot-path queries should avoid admin-only joins and extra shape work. Here the unused `clients` include grows with the number of entitled clients, on every gateway request.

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

## Exercise ladder

Each rung has a **Goal** and a **Check** that you can verify against the code or by running something. Rungs marked *(run)* were executed during the doc review as dependency-free `node --test` checks. The function bodies were copied into a scratch `.mjs` file, with the database replaced by plain objects. The project's own Vitest suite was **not** run: no dependencies are installed in this checkout, and installing was out of scope. Results are listed in `docs/learning/testing-rationale.md`.

### Rung 1: Read the pipeline
- **Goal:** List every exit from `executeGatewayRequest()` with its status code. **Check:** You should find 14 explicit exit sites: 11 throws or rethrows (lines 93, 112, 132, 150, 159, 185, 227, 255, 266, 272, 363) and 3 returns (lines 210, 299, 342). Database or scrypt exceptions add implicit exits on top of these. Compare your list with the table in `docs/architecture/request-lifecycle.md`.
- **Goal:** Find which exits are logged. **Check:** The unlogged ones are lines 93, 159, 227, 266, and 272.

### Rung 2: Algorithms in isolation
- **Goal:** Predict the sliding-window decision at a window boundary. **Check** *(run)*: 120 requests at second 59, then 1 request at second 60 → rejected. At second 90 → admitted (weighted count 60).
- **Goal:** Predict token-bucket admission for the seeded `end-user-burst` policy. **Check** *(run)*: 15 same-instant requests → 10 admitted. The last rejection reports `Retry-After: 1`. One second later → admitted.
- **Goal:** Find the stale-previous-window bug. **Check** *(run)*: A counter filled to 120 and then left idle for 10 minutes still rejects the next request. Explain the bug using `rate-limit-service.ts:39-46`.

### Rung 3: Concurrency
- **Goal:** Show the lost update in the limiter. **Check** *(run, as a model)*: Two evaluations computed from the same snapshot at count 119/120 are both admitted, and both write 120. In a real database this corresponds to two transactions interleaving between `rate-limit-service.ts:33` and line 52.
- **Goal:** Show the lost update in the breaker. **Check** *(run, as a model)*: Five failure decisions from a snapshot with `failureCount: 3` all write `failureCount: 4, state: CLOSED`. Sequential failures trip at exactly 5 *(run)*.
- **Goal:** Design the atomic fix. **Check:** Write the single SQL `UPDATE ... RETURNING` that increments only when under the limit. Explain why it needs no surrounding transaction.

### Rung 4: Boundaries and errors
- **Goal:** Prove the route-handler bug without Next.js. **Check** *(run)*: An `async` function that does `try { return p } catch {}` rejects when `p` rejects. With `return await p`, the `catch` runs.
- **Goal:** Find the contract-validation holes. **Check** *(run)*: `{ name: 42 }` passes a `string` field. `{ name: null }` passes `required`. `{ amount: true }` passes a `number` field. A contract header written `X-Client-Key` always fails as "required".
- **Goal:** Find the credential forward. **Check:** Trace `request.headers` from `gateway-execution-service.ts:312` to `upstream-proxy-service.ts:26` and list what reaches the upstream.

### Rung 5: Operate it
- **Goal:** Recover a route stuck in HALF_OPEN. **Check:** Write the exact `UPDATE "CircuitBreakerState" ...` that you would run, and the code change (rung 3 or a probe timeout) that makes it unnecessary.
- **Goal:** Explain why the dashboard's error rate differs from what clients experience. **Check:** `errorRate` counts every non-`SUCCESS` outcome (`gateway-metrics-repository.ts:112-115`). Unlogged exits are missing from it. Upstream 4xx responses count as `SUCCESS` (`gateway-execution-service.ts:336`).

## Honesty cap on these docs
The review that produced this expansion was asked for a 5-7x word increase. The docs were expanded only as far as the code supports with verifiable traces, line references, checks, and findings. The repo has about 90 tracked files. The gateway logic sits in six files under `src/services/gateway/`, plus the route handler, the contract validator, and two repositories. Going further would have meant repeating the same paths or adding generic material, so the expansion stops at roughly 2.5x (about 5,100 → 13,200 words across the ten docs). Every line number was read from the current files at the time of writing. If you change a file, re-check the references that point into it.
