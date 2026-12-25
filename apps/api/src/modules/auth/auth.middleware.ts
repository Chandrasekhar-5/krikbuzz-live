import type { NextFunction, Request, RequestHandler, Response } from "express";

import { type AuthRole, type JwtConfig, verifyAccessToken } from "./jwt.js";

export interface AuthenticatedContext {
  userId: string;
  role: AuthRole;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedContext;
    }
  }
}

function unauthorized(response: Response): void {
  response.status(401).json({
    error: { code: "UNAUTHORIZED", message: "Authentication required.", details: [] },
  });
}

export function requireAuthentication(config: JwtConfig): RequestHandler {
  return (request: Request, response: Response, next: NextFunction): void => {
    const authorization = request.header("authorization");
    const match = authorization?.match(/^Bearer ([^\s]+)$/i);
    if (!match) {
      unauthorized(response);
      return;
    }
    const claims = verifyAccessToken(match[1], config);
    if (!claims) {
      unauthorized(response);
      return;
    }
    request.auth = claims;
    next();
  };
}

export function requireRoles(...roles: AuthRole[]): RequestHandler {
  return (request: Request, response: Response, next: NextFunction): void => {
    if (!request.auth) {
      unauthorized(response);
      return;
    }
    if (!roles.includes(request.auth.role)) {
      response.status(403).json({
        error: { code: "FORBIDDEN", message: "You are not allowed to perform this action.", details: [] },
      });
      return;
    }
    next();
  };
}
