/**
 * What this file does:
 * Validates gateway request bodies, query params, and headers against the contract stored on a route.
 * What calls it:
 * src/services/gateway/gateway-execution-service.ts.
 * What it calls:
 * zod-based admin schema definitions from src/lib/validation/admin-route-schemas.ts.
 * One thing a junior engineer would likely get wrong:
 * Only validating JSON bodies and forgetting that malformed query or auth-related headers can be just as dangerous.
 */
import { z } from "zod";

import { routeContractSchema } from "@/lib/validation/admin-route-schemas";

type Primitive = string | number | boolean;

type ValidationSource = Record<string, Primitive | undefined>;

function validateFields(source: ValidationSource, fields: z.infer<typeof routeContractSchema>["body"]) {
  for (const field of fields) {
    const value = source[field.name];

    if (field.required && (value === undefined || value === "")) {
      return `${field.name} is required`;
    }

    if (value === undefined) {
      continue;
    }

    if (field.type === "number" && Number.isNaN(Number(value))) {
      return `${field.name} must be a number`;
    }

    if (field.type === "boolean" && !["true", "false", true, false].includes(value)) {
      return `${field.name} must be a boolean`;
    }
  }

  return null;
}

export function validateGatewayContract(input: {
  contract: unknown;
  body: Record<string, Primitive | undefined>;
  query: Record<string, Primitive | undefined>;
  headers: Record<string, Primitive | undefined>;
}) {
  const contract = routeContractSchema.parse(input.contract);
  const bodyError = validateFields(input.body, contract.body);
  const queryError = validateFields(input.query, contract.query);
  const headerError = validateFields(input.headers, contract.headers);

  // ⚠️ SENIOR NOTE: Configuration-driven validation is easy to under-specify.
  // If the contract evolves to nested objects or arrays, flattening rules here will need a deliberate redesign.
  return bodyError ?? queryError ?? headerError;
}
