import { GatewayRouteStatus, HealthStatus, HttpMethod, PrismaClient, UserRole } from "@prisma/client";

import { hashPassword } from "../src/lib/auth/password";

const prisma = new PrismaClient();

async function main() {
  await prisma.gatewayRequestLog.deleteMany();
  await prisma.gatewayClientRoute.deleteMany();
  await prisma.gatewayClient.deleteMany();
  await prisma.rateLimitCounter.deleteMany();
  await prisma.rateLimitPolicy.deleteMany();
  await prisma.circuitBreakerState.deleteMany();
  await prisma.gatewayRoute.deleteMany();
  await prisma.upstreamNode.deleteMany();
  await prisma.serviceMembership.deleteMany();
  await prisma.upstreamService.deleteMany();
  await prisma.user.deleteMany();

  const admin = await prisma.user.create({
    data: {
      email: "admin@pulsegate.dev",
      name: "Riley Admin",
      passwordHash: hashPassword("password123"),
      role: UserRole.PLATFORM_ADMIN
    }
  });

  const operator = await prisma.user.create({
    data: {
      email: "ops@pulsegate.dev",
      name: "Morgan Ops",
      passwordHash: hashPassword("password123"),
      role: UserRole.OPERATIONS_ENGINEER
    }
  });

  const analyst = await prisma.user.create({
    data: {
      email: "analyst@pulsegate.dev",
      name: "Casey Analyst",
      passwordHash: hashPassword("password123"),
      role: UserRole.ANALYST
    }
  });

  const billingService = await prisma.upstreamService.create({
    data: {
      name: "Billing API",
      slug: "billing-api",
      description: "Processes invoices and payment methods for customer accounts.",
      basePath: "/v1",
      healthStatus: HealthStatus.HEALTHY,
      nodes: {
        create: [
          {
            label: "billing-us-west",
            baseUrl: "https://billing-west.internal",
            weight: 1,
            timeoutMs: 2500,
            isActive: true
          },
          {
            label: "billing-us-east",
            baseUrl: "https://billing-east.internal",
            weight: 1,
            timeoutMs: 2500,
            isActive: true
          }
        ]
      }
    }
  });

  const analyticsService = await prisma.upstreamService.create({
    data: {
      name: "Analytics API",
      slug: "analytics-api",
      description: "Streams usage analytics and account event summaries.",
      basePath: "/internal",
      healthStatus: HealthStatus.DEGRADED,
      nodes: {
        create: [
          {
            label: "analytics-primary",
            baseUrl: "https://analytics.internal",
            weight: 1,
            timeoutMs: 3000,
            isActive: true
          }
        ]
      }
    }
  });

  await prisma.serviceMembership.createMany({
    data: [
      { userId: operator.id, serviceId: billingService.id },
      { userId: analyst.id, serviceId: analyticsService.id }
    ]
  });

  const billingRoute = await prisma.gatewayRoute.create({
    data: {
      serviceId: billingService.id,
      name: "List invoices",
      routeKey: "billing-list-invoices",
      pathTemplate: "/invoices",
      method: HttpMethod.GET,
      status: GatewayRouteStatus.ACTIVE,
      requiresAuth: true,
      allowedScopes: ["billing.read"],
      requestSchema: {
        body: [],
        query: [],
        headers: [{ name: "x-client-key", type: "string", required: true }]
      },
      cacheTtlSeconds: 60,
      cacheMethods: ["GET"],
      circuitFailureThreshold: 5,
      circuitRecoveryWindowSec: 30,
      policies: {
        create: [
          {
            name: "client-default",
            algorithm: "SLIDING_WINDOW",
            scope: "CLIENT",
            maxRequests: 120,
            windowSeconds: 60
          },
          {
            name: "end-user-burst",
            algorithm: "TOKEN_BUCKET",
            scope: "END_USER",
            maxRequests: 30,
            windowSeconds: 60,
            refillRatePerSec: 1,
            burstCapacity: 10
          }
        ]
      },
      circuitBreaker: {
        create: {}
      }
    }
  });

  const analyticsRoute = await prisma.gatewayRoute.create({
    data: {
      serviceId: analyticsService.id,
      name: "Event summary",
      routeKey: "analytics-event-summary",
      pathTemplate: "/events/summary",
      method: HttpMethod.GET,
      status: GatewayRouteStatus.DEGRADED,
      requiresAuth: true,
      allowedScopes: ["analytics.read"],
      requestSchema: {
        body: [],
        query: [],
        headers: [{ name: "x-client-key", type: "string", required: true }]
      },
      cacheTtlSeconds: 15,
      cacheMethods: ["GET"],
      circuitFailureThreshold: 3,
      circuitRecoveryWindowSec: 45,
      policies: {
        create: [
          {
            name: "analytics-clients",
            algorithm: "SLIDING_WINDOW",
            scope: "CLIENT",
            maxRequests: 40,
            windowSeconds: 60
          }
        ]
      },
      circuitBreaker: {
        create: {
          state: "OPEN",
          failureCount: 3,
          lastFailureAt: new Date(Date.now() - 1000 * 60),
          nextRetryAt: new Date(Date.now() + 1000 * 30)
        }
      }
    }
  });

  const mobileClient = await prisma.gatewayClient.create({
    data: {
      name: "Mobile app",
      clientKey: "mobile-app",
      apiKeyHash: hashPassword("demo-mobile-secret"),
      ownerUserId: admin.id,
      allowedScopes: ["billing.read", "analytics.read"],
      routes: {
        create: [{ routeId: billingRoute.id }, { routeId: analyticsRoute.id }]
      }
    }
  });

  await prisma.gatewayRequestLog.createMany({
    data: [
      {
        routeId: billingRoute.id,
        clientId: mobileClient.id,
        endUserKey: "user-17",
        method: HttpMethod.GET,
        path: "/api/gateway/billing-list-invoices",
        upstreamUrl: "https://billing-west.internal/v1/invoices",
        statusCode: 200,
        latencyMs: 82,
        outcome: "SUCCESS",
        cacheHit: false,
        requestSizeBytes: 0,
        responseSizeBytes: 1480
      },
      {
        routeId: billingRoute.id,
        clientId: mobileClient.id,
        endUserKey: "user-17",
        method: HttpMethod.GET,
        path: "/api/gateway/billing-list-invoices",
        upstreamUrl: "https://billing-east.internal/v1/invoices",
        statusCode: 429,
        latencyMs: 4,
        outcome: "RATE_LIMITED",
        cacheHit: false,
        requestSizeBytes: 0,
        responseSizeBytes: 0
      },
      {
        routeId: analyticsRoute.id,
        clientId: mobileClient.id,
        endUserKey: "user-99",
        method: HttpMethod.GET,
        path: "/api/gateway/analytics-event-summary",
        upstreamUrl: "https://analytics.internal/internal/events/summary",
        statusCode: 503,
        latencyMs: 12,
        outcome: "SHORT_CIRCUITED",
        cacheHit: false,
        requestSizeBytes: 0,
        responseSizeBytes: 0
      }
    ]
  });

  console.log("Seed complete");
  console.log("Admin login: admin@pulsegate.dev / password123");
  console.log("Demo gateway client: mobile-app / demo-mobile-secret");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
