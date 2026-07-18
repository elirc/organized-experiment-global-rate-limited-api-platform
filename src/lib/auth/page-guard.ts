import { redirect } from "next/navigation";

import { AppError } from "@/lib/errors";
import { requireCurrentAdmin } from "@/services/auth/auth-service";

export async function requirePageAdmin() {
  try {
    return await requireCurrentAdmin();
  } catch (error) {
    if (error instanceof AppError && error.status === 401) {
      redirect("/login");
    }

    throw error;
  }
}
