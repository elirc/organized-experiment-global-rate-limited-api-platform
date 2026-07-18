# Architecture Overview

PulseGate is a Next.js full-stack control plane and gateway runtime. The admin UI lives in `src/app/*` and stays thin by calling service-layer read models such as `src/services/admin/dashboard-service.ts` and `src/services/admin/metrics-service.ts`. Admin API routes in `src/app/api/admin/**/route.ts` enforce auth through `src/lib/middleware/with-admin-access.ts` before they hand validated input to service-layer mutations.

The core backend layers are split deliberately:

- `src/lib/*`
  Reusable boundaries such as session verification in `src/lib/auth/session.ts`, role checks in `src/lib/auth/permissions.ts`, request helpers in `src/lib/http/request.ts`, and gateway contract validation in `src/lib/validation/gateway-contract.ts`.
- `src/services/admin/*`
  Business logic for admin operations. For example, `src/services/admin/gateway-route-service.ts` owns route lifecycle rules and `src/services/admin/gateway-client-service.ts` owns one-time API key issuance.
- `src/services/gateway/*`
  The hot path for live traffic. `src/services/gateway/gateway-execution-service.ts` orchestrates lookup, auth, validation, rate limiting, circuit breaking, caching, load balancing, proxying, and metrics writes.
- `src/repositories/*`
  Database boundaries. `src/repositories/upstream-service-repository.ts` and `src/repositories/gateway-route-repository.ts` are where service-scope filters are applied so restricted users do not see every service.
- `prisma/*`
  Persistence schema in `prisma/schema.prisma` and runnable demo data in `prisma/seed.ts`.

The top-level folder relationship is:

- `src/app`
  Request entry points and pages.
- `src/components`
  Presentation-only React components such as `src/components/forms/route-create-form.tsx`.
- `src/hooks`
  Client-side mutation/query wrappers like `src/hooks/use-transition-route.ts`.
- `src/services`
  Business rules and orchestration.
- `src/repositories`
  Prisma queries and transactional persistence.
- `docs`
  Flow-oriented learning material anchored to the code above.
