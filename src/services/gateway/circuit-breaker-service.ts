/**
 * What this file does:
 * Enforces the circuit breaker state machine around upstream calls.
 * What calls it:
 * src/services/gateway/gateway-execution-service.ts.
 * What it calls:
 * src/repositories/circuit-breaker-repository.ts and Prisma transactions.
 * One thing a junior engineer would likely get wrong:
 * Opening the breaker after any single error without a recovery strategy, which turns transient blips into outages.
 */
import { CircuitState } from "@prisma/client";

import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { updateCircuitBreaker } from "@/repositories/circuit-breaker-repository";

export function assertCircuitAllowsRequest(input: {
  breaker: {
    state: CircuitState;
    nextRetryAt: Date | null;
    halfOpenProbeUsed: boolean;
  };
}) {
  if (input.breaker.state === "OPEN") {
    const retryAt = input.breaker.nextRetryAt?.getTime() ?? 0;

    if (retryAt > Date.now()) {
      throw new AppError(503, "Circuit breaker is open");
    }
  }

  if (input.breaker.state === "HALF_OPEN" && input.breaker.halfOpenProbeUsed) {
    throw new AppError(503, "Circuit breaker half-open probe already used");
  }
}

export async function recordCircuitSuccess(route: {
  id: string;
}) {
  await prisma.$transaction(async (tx) => {
    await updateCircuitBreaker(tx, route.id, {
      state: "CLOSED",
      failureCount: 0,
      lastFailureAt: null,
      nextRetryAt: null,
      halfOpenProbeUsed: false
    });
  });
}

export async function recordCircuitFailure(route: {
  id: string;
  circuitFailureThreshold: number;
  circuitRecoveryWindowSec: number;
  circuitBreaker: {
    failureCount: number;
    state: CircuitState;
  };
}) {
  const nextFailureCount = route.circuitBreaker.failureCount + 1;
  const opensCircuit =
    route.circuitBreaker.state === "HALF_OPEN" || nextFailureCount >= route.circuitFailureThreshold;

  await prisma.$transaction(async (tx) => {
    await updateCircuitBreaker(tx, route.id, {
      state: opensCircuit ? "OPEN" : route.circuitBreaker.state,
      failureCount: nextFailureCount,
      lastFailureAt: new Date(),
      nextRetryAt: opensCircuit
        ? new Date(Date.now() + route.circuitRecoveryWindowSec * 1000)
        : null,
      halfOpenProbeUsed: route.circuitBreaker.state === "HALF_OPEN"
    });
  });
}

export async function moveCircuitToHalfOpen(routeId: string) {
  await prisma.$transaction(async (tx) => {
    await updateCircuitBreaker(tx, routeId, {
      state: "HALF_OPEN",
      failureCount: 0,
      lastFailureAt: null,
      nextRetryAt: null,
      halfOpenProbeUsed: false
    });
  });
}

export async function consumeHalfOpenProbe(routeId: string) {
  await prisma.$transaction(async (tx) => {
    await updateCircuitBreaker(tx, routeId, {
      state: "HALF_OPEN",
      failureCount: 0,
      lastFailureAt: null,
      nextRetryAt: null,
      halfOpenProbeUsed: true
    });
  });
}
