import { ok } from "@/lib/http/api-response";
import { logoutAdmin } from "@/services/auth/auth-service";

export async function POST() {
  await logoutAdmin();
  return ok({ success: true });
}
