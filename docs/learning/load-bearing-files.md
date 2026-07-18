# Load-Bearing Files

## src/services/gateway/gateway-execution-service.ts
- What it does: Runs the live gateway pipeline for every proxied request.
- What calls it: `src/app/api/gateway/[routeKey]/route.ts`.
- What it calls: `src/repositories/gateway-route-repository.ts`, `src/repositories/gateway-client-repository.ts`, `src/services/gateway/rate-limit-service.ts`, `src/services/gateway/circuit-breaker-service.ts`, `src/services/gateway/load-balancer-service.ts`, `src/services/gateway/upstream-proxy-service.ts`, and `src/repositories/gateway-metrics-repository.ts`.
- What would break or become insecure if this file were wrong: Auth bypass, missing validation, weak rate limiting, no circuit protection, or missing audit-quality telemetry.
- What a junior engineer would likely miswrite here: Putting some of the checks in route handlers or helper files until no one can see the full request policy in one place.

## src/lib/middleware/with-admin-access.ts
- What it does: Central admin API auth and capability enforcement.
- What calls it: `src/app/api/admin/services/route.ts`, `src/app/api/admin/routes/route.ts`, `src/app/api/admin/routes/[routeId]/status/route.ts`, `src/app/api/admin/clients/route.ts`, and `src/app/api/admin/metrics/route.ts`.
- What it calls: `src/services/auth/auth-service.ts`, `src/lib/auth/permissions.ts`, and `src/lib/http/api-response.ts`.
- What would break or become insecure if this file were wrong: Any admin route could become callable without a valid session or with the wrong role.
- What a junior engineer would likely miswrite here: Parsing and acting on request payloads before the auth gate has even run.

## src/services/auth/auth-service.ts
- What it does: Login plus current-actor resolution.
- What calls it: `src/app/api/auth/login/route.ts`, `src/lib/middleware/with-admin-access.ts`, and `src/lib/auth/page-guard.ts`.
- What it calls: `src/repositories/user-repository.ts`, `src/lib/auth/password.ts`, `src/lib/auth/session.ts`, and `src/lib/auth/access-scope.ts`.
- What would break or become insecure if this file were wrong: Sessions would not map cleanly to the current user and role, or revoked memberships would stay effective.
- What a junior engineer would likely miswrite here: Returning the cookie role blindly instead of reloading the user and scope.

## src/lib/auth/access-scope.ts
- What it does: Builds the service allow-list that non-admin actors carry through the backend.
- What calls it: `src/services/auth/auth-service.ts`.
- What it calls: `src/repositories/service-membership-repository.ts`.
- What would break or become insecure if this file were wrong: Restricted users could query all services or, worse, empty scope could be treated like full access.
- What a junior engineer would likely miswrite here: Using `null` and `[]` interchangeably.

## src/repositories/upstream-service-repository.ts
- What it does: Scope-aware queries for services and active nodes.
- What calls it: `src/services/admin/upstream-service-service.ts` and `src/services/gateway/gateway-execution-service.ts`.
- What it calls: Prisma through `src/lib/prisma.ts`.
- What would break or become insecure if this file were wrong: A restricted user could see or mutate services outside their membership set.
- What a junior engineer would likely miswrite here: Adding scope filters to one query but forgetting them on the detail query or a future list variant.

## src/repositories/gateway-route-repository.ts
- What it does: Admin route queries plus the live gateway route lookup.
- What calls it: `src/services/admin/gateway-route-service.ts` and `src/services/gateway/gateway-execution-service.ts`.
- What it calls: Prisma through `src/lib/prisma.ts`.
- What would break or become insecure if this file were wrong: The gateway could route requests to paused routes, or admin users could see route config they do not own.
- What a junior engineer would likely miswrite here: Reusing an admin-shaped query in the gateway hot path.

## src/services/gateway/rate-limit-service.ts
- What it does: Implements per-policy rate-limit algorithms.
- What calls it: `src/services/gateway/gateway-execution-service.ts`.
- What it calls: `src/repositories/rate-limit-counter-repository.ts` and Prisma transactions.
- What would break or become insecure if this file were wrong: Abuse protection would under-enforce under load or throttle the wrong subject.
- What a junior engineer would likely miswrite here: Forgetting transaction boundaries around mutable counters.

## src/services/admin/gateway-route-service.ts
- What it does: Route creation and lifecycle enforcement.
- What calls it: `src/app/api/admin/routes/route.ts` and `src/app/api/admin/routes/[routeId]/status/route.ts`.
- What it calls: `src/repositories/gateway-route-repository.ts`, `src/repositories/upstream-service-repository.ts`, and Prisma transactions.
- What would break or become insecure if this file were wrong: Operators could activate invalid routes or skip rollout constraints.
- What a junior engineer would likely miswrite here: Letting the UI decide which status changes are legal.
