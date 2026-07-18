import { NextRequest } from "next/server";
import { ZodError } from "zod";

import { AppError } from "@/lib/errors";
import { fail } from "@/lib/http/api-response";
import { executeGatewayRequest } from "@/services/gateway/gateway-execution-service";

async function handle(request: NextRequest, context: { params: Promise<{ routeKey: string }> }) {
  try {
    const { routeKey } = await context.params;
    return executeGatewayRequest(routeKey, request);
  } catch (error) {
    if (error instanceof AppError) {
      return fail(error.status, error.message, error.details);
    }

    if (error instanceof ZodError) {
      return fail(400, "Invalid gateway request", error.flatten());
    }

    return fail(500, "Unexpected gateway error");
  }
}

export async function GET(request: NextRequest, context: { params: Promise<{ routeKey: string }> }) {
  return handle(request, context);
}

export async function POST(request: NextRequest, context: { params: Promise<{ routeKey: string }> }) {
  return handle(request, context);
}

export async function PUT(request: NextRequest, context: { params: Promise<{ routeKey: string }> }) {
  return handle(request, context);
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ routeKey: string }> }) {
  return handle(request, context);
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ routeKey: string }> }) {
  return handle(request, context);
}
