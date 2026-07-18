/**
 * What this file does:
 * Performs the outbound fetch to an upstream node with timeout protection.
 * What calls it:
 * src/services/gateway/gateway-execution-service.ts.
 * What it calls:
 * The global fetch API and AbortController.
 * One thing a junior engineer would likely get wrong:
 * Letting upstream requests hang forever, which ties up the gateway and defeats rate limiting and resilience controls.
 */
import { HttpMethod } from "@prisma/client";

export async function proxyToUpstream(input: {
  targetUrl: string;
  method: HttpMethod;
  headers: Headers;
  bodyText: string | null;
  timeoutMs: number;
}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), input.timeoutMs);

  try {
    const response = await fetch(input.targetUrl, {
      method: input.method,
      headers: input.headers,
      body: input.bodyText,
      signal: controller.signal,
      cache: "no-store"
    });

    const body = await response.text();

    return {
      status: response.status,
      headers: Object.fromEntries(response.headers.entries()),
      body
    };
  } finally {
    clearTimeout(timeout);
  }
}
