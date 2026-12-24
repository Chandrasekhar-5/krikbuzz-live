export class AuthError extends Error {
  constructor(
    readonly code: "CONFIGURATION" | "DUPLICATE_EMAIL" | "INVALID_CREDENTIALS",
    message: string,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: unknown[] = [],
  ) {
    super(message);
    this.name = "HttpError";
  }
}
