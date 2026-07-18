import { NextRequest } from "next/server";

export async function readJsonBody<T>(request: NextRequest): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

export function getRequestBytes(request: NextRequest) {
  const headerValue = request.headers.get("content-length");
  return headerValue ? Number(headerValue) : 0;
}
