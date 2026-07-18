/**
 * What this file does:
 * Verifies and creates the signed admin session cookie used by the Next.js app and admin APIs.
 * What calls it:
 * src/services/auth/auth-service.ts and src/lib/middleware/with-admin-access.ts.
 * What it calls:
 * node:crypto helpers and next/headers cookie accessors.
 * One thing a junior engineer would likely get wrong:
 * Trusting an unsigned cookie value directly instead of attaching integrity protection and expiration checks.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { cache } from "react";

import { env } from "@/lib/env";

const SESSION_COOKIE = "gateway_admin_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 8;

export type SessionPayload = {
  userId: string;
  role: string;
  expiresAt: number;
};

function sign(value: string) {
  return createHmac("sha256", env.SESSION_SECRET).update(value).digest("hex");
}

function encode(payload: SessionPayload) {
  const json = JSON.stringify(payload);
  const data = Buffer.from(json, "utf8").toString("base64url");
  const signature = sign(data);
  return `${data}.${signature}`;
}

function decode(rawValue: string): SessionPayload | null {
  const [data, signature] = rawValue.split(".");

  if (!data || !signature) {
    return null;
  }

  const expectedSignature = sign(data);
  const signatureBuffer = Buffer.from(signature, "utf8");
  const expectedBuffer = Buffer.from(expectedSignature, "utf8");

  if (
    signatureBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(signatureBuffer, expectedBuffer)
  ) {
    return null;
  }

  const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as SessionPayload;

  if (parsed.expiresAt < Date.now()) {
    return null;
  }

  return parsed;
}

export async function createSessionCookie(userId: string, role: string) {
  const payload: SessionPayload = {
    userId,
    role,
    expiresAt: Date.now() + SESSION_TTL_MS
  };

  const store = await cookies();
  store.set(SESSION_COOKIE, encode(payload), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(payload.expiresAt)
  });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export const getSession = cache(async () => {
  const store = await cookies();
  const rawValue = store.get(SESSION_COOKIE)?.value;

  if (!rawValue) {
    return null;
  }

  const payload = decode(rawValue);

  // ⚠️ SENIOR NOTE: Cookie integrity is not enough by itself in larger systems.
  // You eventually need revocation or rotation support so a deleted user/session cannot keep operating.
  return payload;
});
