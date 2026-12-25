import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { UserRole } from "../../../generated/prisma/client.js";
import { createPrismaClient } from "../../db/prisma.js";
import { AuthService } from "./auth.service.js";
import { AuthError } from "./auth-errors.js";
import { type JwtConfig, verifyAccessToken } from "./jwt.js";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1" && Boolean(process.env.DATABASE_URL);
const postgresDescribe = enabled ? describe : describe.skip;
const prisma = createPrismaClient(
  process.env.DATABASE_URL ?? "postgresql://unused:unused@localhost:5432/unused",
);
const jwtConfig: JwtConfig = { secret: "a".repeat(32), expiresIn: "15m" };

postgresDescribe("PostgreSQL authentication", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("normalizes email, stores an Argon2id hash, and rejects duplicate signup", async () => {
    const email = `auth-${crypto.randomUUID()}@example.test`;
    const service = new AuthService(prisma, jwtConfig);
    try {
      const result = await service.signup({
        name: "Database Fan",
        email: ` ${email.toUpperCase()} `,
        password: "password123",
      });
      expect(result.user).toMatchObject({ email, role: "fan" });
      const stored = await prisma.user.findUniqueOrThrow({ where: { email } });
      expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
      await expect(service.signup({ name: "Duplicate", email, password: "password123" }))
        .rejects.toMatchObject({ code: "DUPLICATE_EMAIL" } satisfies Partial<AuthError>);
    } finally {
      await prisma.user.deleteMany({ where: { email } });
    }
  });

  it("logs in with normalized email and maps database roles in responses and tokens", async () => {
    const suffix = crypto.randomUUID();
    const fanEmail = `auth-fan-${suffix}@example.test`;
    const adminEmail = `auth-admin-${suffix}@example.test`;
    const service = new AuthService(prisma, jwtConfig);
    try {
      const signup = await service.signup({
        name: "Database Login Fan",
        email: fanEmail,
        password: "password123",
      });
      const login = await service.login({
        email: ` ${fanEmail.toUpperCase()} `,
        password: "password123",
      });
      expect(login.user).toMatchObject({ id: signup.user.id, email: fanEmail, role: "fan" });
      expect(verifyAccessToken(login.token, jwtConfig)).toEqual({
        userId: signup.user.id,
        role: "FAN",
      });

      const admin = await service.bootstrapAdmin({
        name: "Database Admin",
        email: adminEmail,
        password: "password123",
      });
      expect(admin).toMatchObject({ email: adminEmail, role: "admin" });
      const storedAdmin = await prisma.user.findUniqueOrThrow({ where: { email: adminEmail } });
      expect(storedAdmin.role).toBe(UserRole.ADMIN);

      await expect(service.login({ email: fanEmail, password: "wrong-password" }))
        .rejects.toMatchObject({ code: "INVALID_CREDENTIALS" } satisfies Partial<AuthError>);
    } finally {
      await prisma.user.deleteMany({ where: { email: { in: [fanEmail, adminEmail] } } });
    }
  });
});
