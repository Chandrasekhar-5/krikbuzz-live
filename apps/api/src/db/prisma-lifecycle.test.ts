import { afterEach, describe, expect, it } from "vitest";

import { disconnectDatabase, getPrismaClient } from "./prisma.js";

describe("process Prisma client", () => {
  afterEach(async () => {
    await disconnectDatabase();
  });

  it("reuses one adapter-backed client without connecting", () => {
    const url = "postgresql://test_user:test_password@localhost:5432/test_database";

    expect(getPrismaClient(url)).toBe(getPrismaClient(url));
  });
});
