import { UserRole, type PrismaClient } from "../../../generated/prisma/client.js";

import { isUniqueConstraintError } from "../cricket/services/persistence-errors.js";
import { AuthError } from "./auth-errors.js";
import { type JwtConfig, signAccessToken } from "./jwt.js";
import { hashPassword, verifyPasswordOrDummy } from "./password.js";

export interface SignupCredentials {
  name: string;
  email: string;
  password: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface SafeAuthUser {
  id: string;
  name: string;
  email: string;
  role: "fan" | "admin";
}

export interface AuthResult {
  token: string;
  user: SafeAuthUser;
}

const userSelection = {
  id: true,
  name: true,
  email: true,
  role: true,
} as const;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function toSafeUser(user: { id: string; name: string; email: string; role: UserRole }): SafeAuthUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role === UserRole.ADMIN ? "admin" : "fan",
  };
}

/** Authentication service; no caller-controlled role is accepted by signup. */
export class AuthService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly jwtConfig: JwtConfig,
  ) {}

  async signup(input: SignupCredentials): Promise<AuthResult> {
    const passwordHash = await hashPassword(input.password);
    try {
      const user = await this.prisma.user.create({
        data: {
          name: input.name,
          email: normalizeEmail(input.email),
          passwordHash,
          role: UserRole.FAN,
        },
        select: userSelection,
      });
      return this.issue(user);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new AuthError("DUPLICATE_EMAIL", "An account with that email already exists.");
      }
      throw error;
    }
  }

  async login(input: LoginCredentials): Promise<AuthResult> {
    const user = await this.prisma.user.findUnique({
      where: { email: normalizeEmail(input.email) },
    });
    const passwordValid = await verifyPasswordOrDummy(user?.passwordHash, input.password);
    if (!user || !passwordValid) {
      throw new AuthError("INVALID_CREDENTIALS", "Invalid email or password.");
    }
    return this.issue(user);
  }

  /** Trusted server-side bootstrap only. No public route exposes this method. */
  async bootstrapAdmin(input: SignupCredentials): Promise<SafeAuthUser> {
    const passwordHash = await hashPassword(input.password);
    try {
      const user = await this.prisma.user.create({
        data: {
          name: input.name,
          email: normalizeEmail(input.email),
          passwordHash,
          role: UserRole.ADMIN,
        },
        select: userSelection,
      });
      return toSafeUser(user);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new AuthError("DUPLICATE_EMAIL", "An account with that email already exists.");
      }
      throw error;
    }
  }

  private issue(user: { id: string; name: string; email: string; role: UserRole }): AuthResult {
    return {
      token: signAccessToken({ userId: user.id, role: user.role }, this.jwtConfig),
      user: toSafeUser(user),
    };
  }
}
