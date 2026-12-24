import argon2 from "argon2";

// OWASP-aligned baseline for an interactive API. The encoded hash carries its parameters.
const argon2idOptions = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32,
} as const;

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, argon2idOptions);
}

let dummyHashPromise: Promise<string> | undefined;

function getDummyHash(): Promise<string> {
  dummyHashPromise ??= hashPassword("krikbuzz-live-dummy-password");
  return dummyHashPromise;
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

/**
 * Verifies a password even when no usable hash exists, so unknown accounts and
 * invalid hashes do not bypass Argon2id work or leak account existence by timing.
 */
export async function verifyPasswordOrDummy(
  hash: string | null | undefined,
  password: string,
): Promise<boolean> {
  if (!hash) {
    await verifyPassword(await getDummyHash(), password);
    return false;
  }
  return verifyPassword(hash, password);
}
