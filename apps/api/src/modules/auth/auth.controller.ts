import { loginSchema, signupSchema } from "@krikbuzz/shared";
import type { Request, RequestHandler, Response } from "express";

import { AuthError, HttpError } from "./auth-errors.js";
import { AuthService, normalizeEmail } from "./auth.service.js";

function normalizedBody(body: unknown): unknown {
  if (typeof body !== "object" || body === null) return body;
  const input = body as Record<string, unknown>;
  return {
    ...input,
    email: typeof input.email === "string" ? normalizeEmail(input.email) : input.email,
  };
}

function validationError(details: unknown[]): HttpError {
  return new HttpError(422, "VALIDATION_ERROR", "Request validation failed.", details);
}

export function createAuthController(service: AuthService): {
  signup: RequestHandler;
  login: RequestHandler;
} {
  return {
    signup: async (request: Request, response: Response): Promise<void> => {
      const parsed = signupSchema.safeParse(normalizedBody(request.body));
      if (!parsed.success) throw validationError(parsed.error.issues);
      const result = await service.signup(parsed.data);
      response.set("Cache-Control", "no-store").status(201).json(result);
    },
    login: async (request: Request, response: Response): Promise<void> => {
      const parsed = loginSchema.safeParse(normalizedBody(request.body));
      if (!parsed.success) throw validationError(parsed.error.issues);
      try {
        const result = await service.login(parsed.data);
        response.set("Cache-Control", "no-store").status(200).json(result);
      } catch (error) {
        if (error instanceof AuthError && error.code === "INVALID_CREDENTIALS") {
          throw new HttpError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
        }
        throw error;
      }
    },
  };
}
