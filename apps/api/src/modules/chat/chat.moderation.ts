export type ModerationAction = "ALLOW" | "BLOCK" | "REVIEW";

export interface ModerationResult {
  action: ModerationAction;
  reason?: string;
}

export interface RateLimitInfo {
  allowed: boolean;
  retryAfterMs?: number;
  attemptsRemaining: number;
}

/**
 * Deterministic chat moderation with sliding-window rate limiting.
 *
 * No paid APIs. Decisions are made locally using pattern matching:
 * - BLOCK: obvious abuse (spam keywords, shouting, excessive repetition, symbol-heavy)
 * - REVIEW: ambiguous content (URLs, phone numbers, email addresses)
 * - ALLOW: everything else
 *
 * Rate limit: 5 message attempts per user per rolling 10-second window.
 * Every POST attempt counts toward the limit, regardless of moderation outcome.
 */
export class ChatModerator {
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private readonly userAttempts = new Map<string, { count: number; windowStart: number }>();

  private static readonly BLOCKED_KEYWORDS = [
    "viagra",
    "casino",
    "lottery",
    "phishing",
    "malware",
    "scam",
    "betting site",
    "crypto scam",
  ];

  private static readonly REVIEW_PATTERNS = [
    /https?:\/\/\S/, // URLs
    /\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/, // phone numbers
    /[^\s@]+@[^\s@]+\.[^\s@]+/, // email addresses
  ];

  constructor(maxAttempts = 5, windowMs = 10_000) {
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
  }

  /**
   * Records a message attempt for a user and returns whether it is allowed.
   * Every call counts as an attempt, even if the content is later blocked.
   */
  recordAttempt(userId: string): RateLimitInfo {
    const now = Date.now();
    let record = this.userAttempts.get(userId);

    if (!record || now > record.windowStart + this.windowMs) {
      record = { count: 1, windowStart: now };
      this.userAttempts.set(userId, record);
    } else {
      record.count += 1;
    }

    if (record.count > this.maxAttempts) {
      const retryAfter = record.windowStart + this.windowMs - now;
      return {
        allowed: false,
        retryAfterMs: retryAfter > 0 ? retryAfter : 0,
        attemptsRemaining: 0,
      };
    }

    return {
      allowed: true,
      attemptsRemaining: this.maxAttempts - record.count,
    };
  }

  /**
   * Moderates message content. Returns ALLOW, BLOCK, or REVIEW.
   * Does not depend on rate limit state.
   */
  moderateContent(text: string): ModerationResult {
    const lower = text.toLowerCase();

    // Deterministic block: obvious abuse keywords.
    for (const keyword of ChatModerator.BLOCKED_KEYWORDS) {
      if (lower.includes(keyword)) {
        return { action: "BLOCK", reason: "Content contains prohibited terms." };
      }
    }

    // Deterministic block: all-caps shouting (longer than 20 chars).
    if (text.length > 20 && text === text.toUpperCase() && /[A-Z]/.test(text)) {
      return { action: "BLOCK", reason: "Content violates community standards." };
    }

    // Deterministic block: excessive character repetition (5+ identical chars).
    if (/(.)\1{4,}/.test(text)) {
      return { action: "BLOCK", reason: "Content violates community standards." };
    }

    // Deterministic block: symbol-heavy messages (< 50% alphanumeric).
    const alphanumericCount = (text.match(/[a-zA-Z0-9]/g) || []).length;
    if (text.length > 0 && alphanumericCount / text.length < 0.5) {
      return { action: "BLOCK", reason: "Content violates community standards." };
    }

    // Review: ambiguous content requiring semantic inspection.
    for (const pattern of ChatModerator.REVIEW_PATTERNS) {
      if (pattern.test(text)) {
        return { action: "REVIEW", reason: "Content requires review." };
      }
    }

    return { action: "ALLOW" };
  }
}
