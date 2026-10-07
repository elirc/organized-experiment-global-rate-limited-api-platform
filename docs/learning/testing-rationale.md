# Testing Rationale

`src/lib/middleware/with-admin-access.test.ts` — `rejects a role without the required capability`
This matters because admin routes are the sharpest objects in the platform. If capability enforcement regresses here, an analyst can mutate services, routes, or clients. A fuller production suite would add integration tests for every protected route and session edge cases like expired cookies and deleted users.

`src/lib/validation/admin-route-schemas.test.ts` — `rejects malformed route definitions at the validation boundary`
This matters because route config is effectively executable infrastructure policy. If malformed route keys, empty policy lists, or bad recovery thresholds get past the Zod boundary, the gateway hot path inherits invalid state it should never have seen. A fuller production suite would add focused tests for each schema branch, especially contract validation and cache/circuit policy interactions.

`src/services/admin/gateway-route-service.test.ts` — `blocks invalid route lifecycle transitions`
This matters because status transitions are where rollout safety lives. If a paused route can jump to an illegal state, operators can bypass the invariants the rest of the runtime assumes. A fuller production suite would add transition matrices, activation precondition tests, and concurrent mutation scenarios.

`src/repositories/upstream-service-repository.test.ts` — `applies service-scope filters for restricted users`
This matters because ownership leaks happen at the query layer, not the UI layer. The risk is a restricted user seeing another team’s service metadata because one repository forgot the scope filter. A fuller production suite would add integration tests against a real database with multiple users, memberships, and services to prove actual row isolation.

## What the four tests do and do not prove

| Test file | Mocks | Proves | Does not prove |
| --- | --- | --- | --- |
| `with-admin-access.test.ts` | `requireCurrentAdmin` (lines 5-9) | the wrapper returns 403 before the handler for ANALYST + `services:write` (lines 23-31) | that every admin route uses the wrapper with the right capability string |
| `admin-route-schemas.test.ts` | none | one malformed payload fails `safeParse` (lines 9-25) | *which* field failed. The payload has eight invalid fields (bad cuid, short name, bad key, path without `/`, empty scopes, threshold 0, recovery window 2 < 5, empty policies), so removing any single rule would not fail this test |
| `gateway-route-service.test.ts` | route repo, service repo, `prisma.$transaction` (lines 6-25) | PAUSED → DEGRADED is rejected and no write happens (lines 31-51) | legal transitions; the "ACTIVE needs a policy" guard (`gateway-route-service.ts:96-98`); concurrency |
| `upstream-service-repository.test.ts` | `prisma.upstreamService.findMany` (lines 5-13) | the restricted-scope filter shape (lines 25-33) | the `PLATFORM_ADMIN` (`null`) branch; the other scoped repositories |

There is **no test** that touches `src/services/gateway/*`, the gateway route handler, the cache, or the contract validator. The gateway hot path, which is the subject of the project name, has no test coverage.

## Checks run during the doc review

The project's Vitest suite was **not** run. No dependencies are installed in this checkout, and installing them was out of scope for a docs pass. Instead, the pure logic was copied into a scratch `.mjs` file and run with `node --test` on Node 22.16.0, with no packages and with the database replaced by plain objects. All 11 checks passed. "Passed" means the asserted behaviour, including the defects, was confirmed.

| # | Check | Source under test | Result |
| --- | --- | --- | --- |
| 1 | Sliding window admits exactly 120 of 200 same-window requests | `rate-limit-service.ts:19-67` | pass |
| 2 | At a window boundary the previous count weighs ~1.0 (reject); at mid-window, 0.5 (admit) | same | pass |
| 3 | A counter idle for 10 minutes still rejects (stale previous window) | `rate-limit-service.ts:39-46` | pass (defect confirmed) |
| 4 | Two evaluations from one snapshot at 119/120 both admit and both write 120 | same | pass (lost update modelled) |
| 5 | Token bucket (burst 10, 1/s): 10 of 15 admitted, `Retry-After` 1, refill after 1 s | `rate-limit-service.ts:70-99` | pass |
| 6 | Breaker trips at exactly the 5th sequential failure | `circuit-breaker-service.ts:51-75` | pass |
| 7 | Five failures from one snapshot (count 3) all write count 4, still CLOSED | same | pass (lost update modelled) |
| 8 | `try { return p }` rejects past `catch`; `return await p` is caught | pattern from `route.ts:8-23` | pass (defect confirmed) |
| 9 | Contract: number passes `string`, `null` passes `required`, `true` passes `number` | `gateway-contract.ts:19-41` | pass (defects confirmed) |
| 10 | Contract header named `X-Client-Key` always fails; `x-client-key` passes | `gateway-contract.ts` + `gateway-execution-service.ts:36-44` | pass |
| 11 | Round-robin alternates nodes with weights 100 and 1 | `load-balancer-service.ts:15-28` | pass (`weight` ignored) |

Checks 4 and 7 are **models**. They demonstrate the arithmetic consequence of two requests reading the same snapshot. They do not demonstrate that Postgres interleaves the two transactions that way. Reproducing that would need a database and concurrent clients.

## Tests worth adding, in priority order
1. **Gateway route handler.** Call the exported `GET` with an unknown `routeKey` (repository mocked to return null) and assert a JSON 404. This fails today. It is the cheapest test that catches the most damaging bug.
2. **Rate-limit math.** Unit tests for `evaluateSlidingWindow()` and `evaluateTokenBucket()`, with `prisma.$transaction` mocked to pass a fake `tx` (the same mocking pattern `gateway-route-service.test.ts:8` already uses). Include the idle-counter case.
3. **Concurrency against a real database.** Fire 50 parallel requests at a policy with `maxRequests: 10` and count admits. Today the expected result is more than 10. The test should pass once counter updates are atomic.
4. **Breaker lifecycle.** Cover OPEN → HALF_OPEN → CLOSED, OPEN → HALF_OPEN → OPEN, and the probe-leak paths (no nodes, cache hit).
5. **Contract validator.** Table-driven tests for each field type, `null`, and mixed-case header names.
6. **Credential stripping.** Assert that `proxyToUpstream()` is called without `x-api-key`, `x-client-key`, or `cookie`.
