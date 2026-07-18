import { NextRequest } from "next/server";
import { ZodError } from "zod";

import { AppError } from "@/lib/errors";
import { fail, ok } from "@/lib/http/api-response";
import { readJsonBody } from "@/lib/http/request";
import { loginSchema } from "@/lib/validation/auth-schemas";
import { loginAdmin } from "@/services/auth/auth-service";

export async function POST(request: NextRequest) {
  try {
    const body = await readJsonBody<unknown>(request);
    const input = loginSchema.parse(body);
    const user = await loginAdmin(input.email, input.password);
    return ok(user);
  } catch (error) {
    if (error instanceof AppError) {
      return fail(error.status, error.message, error.details);
    }

    if (error instanceof ZodError) {
      return fail(400, "Invalid request payload", error.flatten());
    }

    return fail(500, "Unexpected server error");
  }
}
