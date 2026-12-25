import { describe, expect, it } from "vitest";

import { createPrismaClient } from "./prisma.js";

describe("createPrismaClient", () => {
  it("configures the generated Prisma 7 client without opening a connection", async () => {
    const client = createPrismaClient(
      "postgresql://test_user:test_password@localhost:5432/test_database",
    );

    expect(client).toBeDefined();
    await client.$disconnect();
  });
});
