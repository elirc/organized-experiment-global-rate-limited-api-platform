/**
 * What this file does:
 * Evaluates token bucket and sliding window policies against a client or end-user subject key.
 * What calls it:
 * src/services/gateway/gateway-execution-service.ts.
 * What it calls:
 * src/repositories/rate-limit-counter-repository.ts and Prisma transactions.
 * One thing a junior engineer would likely get wrong:
 * Treating all rate limiting like a simple increment counter and missing refill math or overlap between time windows.
 */
import { RateLimitAlgorithm, RateLimitPolicy, RateLimitScope } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import {
  findCounterByPolicyAndSubject,
  upsertCounter
} from "@/repositories/rate-limit-counter-repository";

function getWindowStart(now: Date, windowSeconds: number) {
  const windowMs = windowSeconds * 1000;
  return new Date(Math.floor(now.getTime() / windowMs) * windowMs);
}

type PolicyCheckResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

async function evaluateSlidingWindow(policy: RateLimitPolicy, subjectKey: string): Promise<PolicyCheckResult> {
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    const currentWindowStart = getWindowStart(now, policy.windowSeconds);
    const counter = await findCounterByPolicyAndSubject(tx, policy.id, subjectKey);

    const existingCurrentMatches =
      counter && counter.currentWindowStart.getTime() === currentWindowStart.getTime();

    const currentCount = existingCurrentMatches ? counter.currentCount : 0;
    const previousCount =
      counter && counter.currentWindowStart.getTime() !== currentWindowStart.getTime()
        ? counter.currentCount
        : counter?.previousCount ?? 0;
    const previousWindowStart =
      counter && counter.currentWindowStart.getTime() !== currentWindowStart.getTime()
        ? counter.currentWindowStart
        : counter?.previousWindowStart ?? null;
    const elapsedRatio = (now.getTime() - currentWindowStart.getTime()) / (policy.windowSeconds * 1000);
    const weightedCount = currentCount + previousCount * (1 - elapsedRatio);
    const nextCount = currentCount + 1;
    const allowed = weightedCount < policy.maxRequests;

    await upsertCounter(tx, {
      policyId: policy.id,
      subjectKey,
      currentWindowStart,
      currentCount: allowed ? nextCount : currentCount,
      previousWindowStart,
      previousCount,
      tokenCount: counter?.tokenCount ?? null,
      lastRefillAt: counter?.lastRefillAt ?? null
    });

    return {
      allowed,
      retryAfterSeconds: policy.windowSeconds
    };
  });
}

async function evaluateTokenBucket(policy: RateLimitPolicy, subjectKey: string): Promise<PolicyCheckResult> {
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    const counter = await findCounterByPolicyAndSubject(tx, policy.id, subjectKey);
    const capacity = policy.burstCapacity ?? policy.maxRequests;
    const refillRate = policy.refillRatePerSec ?? policy.maxRequests / policy.windowSeconds;
    const lastRefillAt = counter?.lastRefillAt ?? now;
    const lastTokens = counter?.tokenCount ?? capacity;
    const elapsedSeconds = (now.getTime() - lastRefillAt.getTime()) / 1000;
    const refilledTokens = Math.min(capacity, lastTokens + elapsedSeconds * refillRate);
    const allowed = refilledTokens >= 1;
    const remainingTokens = allowed ? refilledTokens - 1 : refilledTokens;

    await upsertCounter(tx, {
      policyId: policy.id,
      subjectKey,
      currentWindowStart: counter?.currentWindowStart ?? getWindowStart(now, policy.windowSeconds),
      currentCount: counter?.currentCount ?? 0,
      previousWindowStart: counter?.previousWindowStart ?? null,
      previousCount: counter?.previousCount ?? 0,
      tokenCount: remainingTokens,
      lastRefillAt: now
    });

    return {
      allowed,
      retryAfterSeconds: Math.ceil((1 - remainingTokens) / refillRate)
    };
  });
}

function subjectKeyForScope(input: {
  clientId: string;
  endUserKey: string | null;
  scope: RateLimitScope;
}) {
  if (input.scope === "END_USER") {
    return input.endUserKey ?? `anonymous:${input.clientId}`;
  }

  return input.clientId;
}

export async function enforceRateLimits(input: {
  clientId: string;
  endUserKey: string | null;
  policies: RateLimitPolicy[];
}) {
  for (const policy of input.policies) {
    const subjectKey = subjectKeyForScope({
      clientId: input.clientId,
      endUserKey: input.endUserKey,
      scope: policy.scope
    });

    const result =
      policy.algorithm === RateLimitAlgorithm.SLIDING_WINDOW
        ? await evaluateSlidingWindow(policy, subjectKey)
        : await evaluateTokenBucket(policy, subjectKey);

    if (!result.allowed) {
      return {
        allowed: false,
        retryAfterSeconds: result.retryAfterSeconds
      };
    }
  }

  // ⚠️ SENIOR NOTE: Policies are intentionally evaluated independently.
  // Combining them into one shared counter would break per-scope guarantees and hide which policy actually throttled traffic.
  return {
    allowed: true,
    retryAfterSeconds: 0
  };
}
