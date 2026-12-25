import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";

import { AuthError } from "./auth-errors.js";
import {
  type JwtConfig,
  loadJwtConfig,
  signAccessToken,
  verifyAccessToken,
} from "./jwt.js";

const secret = "s".repeat(32);
const config: JwtConfig = { secret, expiresIn: "15m" };
const issuer = "krikbuzz-live";
const audience = "krikbuzz-live-api";

function expectConfigurationError(environment: NodeJS.ProcessEnv): void {
  expect(() => loadJwtConfig(environment)).toThrowError(AuthError);
  try {
    loadJwtConfig(environment);
  } catch (error) {
    expect(error).toMatchObject({ code: "CONFIGURATION" });
  }
}

describe("JWT configuration", () => {
  it("loads a valid secret and defaults token expiry to 15m", () => {
    expect(loadJwtConfig({ JWT_SECRET: secret })).toEqual({ secret, expiresIn: "15m" });
    expect(loadJwtConfig({ JWT_SECRET: secret, JWT_EXPIRES_IN: "1h" })).toEqual({
      secret,
      expiresIn: "1h",
    });
  });

  it("rejects missing, short, or whitespace-only secrets", () => {
    expectConfigurationError({});
    expectConfigurationError({ JWT_SECRET: "short" });
    expectConfigurationError({ JWT_SECRET: " ".repeat(40) });
  });

  it("rejects invalid or zero token lifetimes", () => {
    expectConfigurationError({ JWT_SECRET: secret, JWT_EXPIRES_IN: "15" });
    expectConfigurationError({ JWT_SECRET: secret, JWT_EXPIRES_IN: "0m" });
    expectConfigurationError({ JWT_SECRET: secret, JWT_EXPIRES_IN: "-5m" });
    expectConfigurationError({ JWT_SECRET: secret, JWT_EXPIRES_IN: "15 minutes" });
  });
});

describe("JWT signing and verification", () => {
  it("round-trips the subject and role claims", () => {
    const token = signAccessToken({ userId: "user-1", role: "ADMIN" }, config);
    expect(verifyAccessToken(token, config)).toEqual({ userId: "user-1", role: "ADMIN" });
  });

  it("rejects tokens with wrong signatures, issuer, audience, or algorithm", () => {
    const payload = { role: "FAN" };
    const baseOptions = { subject: "user-1", expiresIn: "15m" as const };
    const wrongSecret = jwt.sign(payload, "w".repeat(32), {
      algorithm: "HS256", issuer, audience, ...baseOptions,
    });
    const wrongIssuer = jwt.sign(payload, secret, {
      algorithm: "HS256", issuer: "other", audience, ...baseOptions,
    });
    const wrongAudience = jwt.sign(payload, secret, {
      algorithm: "HS256", issuer, audience: "other", ...baseOptions,
    });
    const wrongAlgorithm = jwt.sign(payload, secret, {
      algorithm: "HS384", issuer, audience, ...baseOptions,
    });

    expect(verifyAccessToken(wrongSecret, config)).toBeNull();
    expect(verifyAccessToken(wrongIssuer, config)).toBeNull();
    expect(verifyAccessToken(wrongAudience, config)).toBeNull();
    expect(verifyAccessToken(wrongAlgorithm, config)).toBeNull();
  });

  it("rejects tokens without an expiry or with invalid claims", () => {
    const withoutExpiry = jwt.sign({ role: "FAN" }, secret, {
      algorithm: "HS256", subject: "user-1", issuer, audience,
    });
    const withoutSubject = jwt.sign({ role: "FAN" }, secret, {
      algorithm: "HS256", expiresIn: "15m", issuer, audience,
    });
    const invalidRole = jwt.sign({ role: "fan" }, secret, {
      algorithm: "HS256", subject: "user-1", expiresIn: "15m", issuer, audience,
    });

    expect(verifyAccessToken(withoutExpiry, config)).toBeNull();
    expect(verifyAccessToken(withoutSubject, config)).toBeNull();
    expect(verifyAccessToken(invalidRole, config)).toBeNull();
    expect(verifyAccessToken("not-a-jwt", config)).toBeNull();
  });
});
