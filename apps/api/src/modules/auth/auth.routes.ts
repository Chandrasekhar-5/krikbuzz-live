import { Router, type ErrorRequestHandler } from "express";

import { AuthError, HttpError } from "./auth-errors.js";
import { createAuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";

function isBodyParserError(error: unknown, type: string): boolean {
  return typeof error === "object" && error !== null
    && "type" in error && (error as { type?: unknown }).type === type;
}

export function createAuthRouter(service: AuthService): Router {
  const router = Router();
  const controller = createAuthController(service);
  router.post("/signup", controller.signup);
  router.post("/login", controller.login);
  return router;
}

export const authErrorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof HttpError) {
    response.status(error.status).json({
      error: { code: error.code, message: error.message, details: error.details },
    });
    return;
  }
  if (error instanceof AuthError && error.code === "DUPLICATE_EMAIL") {
    response.status(409).json({
      error: { code: "DUPLICATE_EMAIL", message: error.message, details: [] },
    });
    return;
  }
  if (isBodyParserError(error, "entity.parse.failed")) {
    response.status(400).json({
      error: { code: "VALIDATION_ERROR", message: "Malformed JSON request body.", details: [] },
    });
    return;
  }
  if (isBodyParserError(error, "entity.too.large")) {
    response.status(413).json({
      error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large.", details: [] },
    });
    return;
  }
  // Do not expose database, crypto, JWT, or stack details to clients.
  response.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred.", details: [] },
  });
};
