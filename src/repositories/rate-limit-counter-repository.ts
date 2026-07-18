/**
 * What this file does:
 * Persists the mutable state behind token bucket and sliding window rate limit enforcement.
 * What calls it:
 * src/services/gateway/rate-limit-service.ts.
 * What it calls:
 * Prisma via src/lib/prisma.ts or a transactional DbClient.
 * One thing a junior engineer would likely get wrong:
 * Updating counters without a transaction, which makes bursty traffic race and under-enforce the limit.
 */
import { prisma } from "@/lib/prisma";

import type { DbClient } from "./db";

export async function findCounterByPolicyAndSubject(db: DbClient, policyId: string, subjectKey: string) {
  return db.rateLimitCounter.findUnique({
    where: {
      policyId_subjectKey: {
        policyId,
        subjectKey
      }
    }
  });
}

export async function upsertCounter(
  db: DbClient,
  input: {
    id?: string;
    policyId: string;
    subjectKey: string;
    currentWindowStart: Date;
    currentCount: number;
    previousWindowStart?: Date | null;
    previousCount: number;
    tokenCount?: number | null;
    lastRefillAt?: Date | null;
  }
) {
  return db.rateLimitCounter.upsert({
    where: {
      policyId_subjectKey: {
        policyId: input.policyId,
        subjectKey: input.subjectKey
      }
    },
    update: {
      currentWindowStart: input.currentWindowStart,
      currentCount: input.currentCount,
      previousWindowStart: input.previousWindowStart ?? null,
      previousCount: input.previousCount,
      tokenCount: input.tokenCount ?? null,
      lastRefillAt: input.lastRefillAt ?? null
    },
    create: {
      policyId: input.policyId,
      subjectKey: input.subjectKey,
      currentWindowStart: input.currentWindowStart,
      currentCount: input.currentCount,
      previousWindowStart: input.previousWindowStart ?? null,
      previousCount: input.previousCount,
      tokenCount: input.tokenCount ?? null,
      lastRefillAt: input.lastRefillAt ?? null
    }
  });
}
