import jwt, { type SignOptions } from "jsonwebtoken";

import { AuthError } from "./auth-errors.js";

const issuer = "krikbuzz-live";
const audience = "krikbuzz-live-api";
const expiryPattern = /^[1-9]\d*[smhdw]$/;

export type AuthRole = "FAN" | "ADMIN";

export interface JwtConfig {
  secret: string;
  expiresIn: string;
}

export interface AuthTokenClaims {
  userId: string;
  role: AuthRole;
}

export function loadJwtConfig(environment: NodeJS.ProcessEnv = process.env): JwtConfig {
  const secret = environment.JWT_SECRET;
  const expiresIn = environment.JWT_EXPIRES_IN ?? "15m";
  if (!secret || secret.trim().length < 32) {
    throw new AuthError(
      "CONFIGURATION",
      "JWT_SECRET must be configured with at least 32 characters.",
    );
  }
  if (!expiryPattern.test(expiresIn)) {
    throw new AuthError("CONFIGURATION", "JWT_EXPIRES_IN must use a unit such as 15m or 1h.");
  }
  return { secret, expiresIn };
}

export function signAccessToken(claims: AuthTokenClaims, config: JwtConfig): string {
  return jwt.sign(
    { role: claims.role },
    config.secret,
    {
      algorithm: "HS256",
      subject: claims.userId,
      issuer,
      audience,
      expiresIn: config.expiresIn as SignOptions["expiresIn"],
    },
  );
}

export function verifyAccessToken(token: string, config: JwtConfig): AuthTokenClaims | null {
  try {
    const decoded = jwt.verify(token, config.secret, {
      algorithms: ["HS256"],
      issuer,
      audience,
    });
    if (typeof decoded === "string" || typeof decoded.sub !== "string"
      || decoded.sub.length === 0 || typeof decoded.exp !== "number"
      || (decoded.role !== "FAN" && decoded.role !== "ADMIN")) {
      return null;
    }
    return { userId: decoded.sub, role: decoded.role };
  } catch {
    return null;
  }
}
