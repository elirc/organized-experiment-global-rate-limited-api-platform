# Testing Rationale

`src/lib/middleware/with-admin-access.test.ts` — `rejects a role without the required capability`
This matters because admin routes are the sharpest objects in the platform. If capability enforcement regresses here, an analyst can mutate services, routes, or clients. A fuller production suite would add integration tests for every protected route and session edge cases like expired cookies and deleted users.

`src/lib/validation/admin-route-schemas.test.ts` — `rejects malformed route definitions at the validation boundary`
This matters because route config is effectively executable infrastructure policy. If malformed route keys, empty policy lists, or bad recovery thresholds get past the Zod boundary, the gateway hot path inherits invalid state it should never have seen. A fuller production suite would add focused tests for each schema branch, especially contract validation and cache/circuit policy interactions.

`src/services/admin/gateway-route-service.test.ts` — `blocks invalid route lifecycle transitions`
This matters because status transitions are where rollout safety lives. If a paused route can jump to an illegal state, operators can bypass the invariants the rest of the runtime assumes. A fuller production suite would add transition matrices, activation precondition tests, and concurrent mutation scenarios.

`src/repositories/upstream-service-repository.test.ts` — `applies service-scope filters for restricted users`
This matters because ownership leaks happen at the query layer, not the UI layer. The risk is a restricted user seeing another team’s service metadata because one repository forgot the scope filter. A fuller production suite would add integration tests against a real database with multiple users, memberships, and services to prove actual row isolation.
