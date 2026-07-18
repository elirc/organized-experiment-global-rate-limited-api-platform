import { describe, expect, it, vi } from "vitest";

import { AppError } from "@/lib/errors";
import { transitionRouteStatus } from "@/services/admin/gateway-route-service";

const findAccessibleRouteById = vi.fn();
const updateGatewayRouteStatus = vi.fn();
const transaction = vi.fn(async (callback: (tx: unknown) => unknown) => callback({}));

vi.mock("@/repositories/gateway-route-repository", () => ({
  findAccessibleRouteById,
  listAccessibleRoutes: vi.fn(),
  createGatewayRoute: vi.fn(),
  updateGatewayRouteStatus
}));

vi.mock("@/repositories/upstream-service-repository", () => ({
  findAccessibleServiceById: vi.fn()
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: transaction
  }
}));

describe("transitionRouteStatus", () => {
  it("blocks invalid route lifecycle transitions", async () => {
    // Why this test exists:
    // If arbitrary status changes are allowed, an operator can bypass rollout and resilience assumptions that downstream teams depend on.
    findAccessibleRouteById.mockResolvedValue({
      id: "route_1",
      status: "PAUSED",
      policies: [{ id: "policy_1" }]
    });

    await expect(
      transitionRouteStatus(
        {
          userId: "user_1",
          role: "OPERATIONS_ENGINEER",
          email: "ops@pulsegate.dev",
          name: "Ops",
          accessibleServiceIds: ["svc_1"]
        },
        "route_1",
        "DEGRADED"
      )
    ).rejects.toBeInstanceOf(AppError);

    expect(updateGatewayRouteStatus).not.toHaveBeenCalled();
  });
});
