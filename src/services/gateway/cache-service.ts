/**
 * What this file does:
 * Provides a swappable in-memory cache adapter for cached gateway responses.
 * What calls it:
 * src/services/gateway/gateway-execution-service.ts.
 * What it calls:
 * Only local memory state.
 * One thing a junior engineer would likely get wrong:
 * Assuming an in-memory cache is production-safe across multiple instances without an interface for a shared backend like Redis.
 */
type CacheEntry = {
  expiresAt: number;
  payload: {
    status: number;
    headers: Record<string, string>;
    body: string;
  };
};

const cacheStore = new Map<string, CacheEntry>();

export function getCachedResponse(key: string) {
  const entry = cacheStore.get(key);

  if (!entry) {
    return null;
  }

  if (entry.expiresAt <= Date.now()) {
    cacheStore.delete(key);
    return null;
  }

  return entry.payload;
}

export function setCachedResponse(
  key: string,
  payload: {
    status: number;
    headers: Record<string, string>;
    body: string;
  },
  ttlSeconds: number
) {
  cacheStore.set(key, {
    payload,
    expiresAt: Date.now() + ttlSeconds * 1000
  });
}
