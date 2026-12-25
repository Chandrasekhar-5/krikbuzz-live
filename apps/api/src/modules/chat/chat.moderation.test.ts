import { describe, expect, it, vi } from "vitest";

import { ChatModerator } from "./chat.moderation.js";

describe("ChatModerator", () => {
  const moderator = new ChatModerator(5, 10_000);

  describe("rate limiting", () => {
    it("allows up to 5 attempts per 10-second window", () => {
      const results = Array.from({ length: 5 }, () =>
        moderator.recordAttempt("user-1"),
      );
      expect(results.every((r) => r.allowed)).toBe(true);
      expect(results[4].attemptsRemaining).toBe(0);
    });

    it("blocks the 6th attempt within the window", () => {
      // Use a fresh user
      const m = new ChatModerator(5, 10_000);
      Array.from({ length: 5 }, () => m.recordAttempt("user-2"));
      const result = m.recordAttempt("user-2");
      expect(result.allowed).toBe(false);
      expect(result.retryAfterMs).toBeGreaterThanOrEqual(0);
      expect(result.attemptsRemaining).toBe(0);
    });

    it("resets the window after 10 seconds", () => {
      const m = new ChatModerator(5, 100); // 100ms window for testing
      Array.from({ length: 5 }, () => m.recordAttempt("user-3"));
      expect(m.recordAttempt("user-3").allowed).toBe(false);

      // Advance time beyond the window
      vi.useFakeTimers();
      vi.advanceTimersByTime(150);
      expect(m.recordAttempt("user-3").allowed).toBe(true);
      vi.useRealTimers();
    });

    it("tracks rate limits per user independently", () => {
      const m = new ChatModerator(1, 10_000);
      m.recordAttempt("user-a");
      expect(m.recordAttempt("user-a").allowed).toBe(false);
      expect(m.recordAttempt("user-b").allowed).toBe(true);
    });
  });

  describe("content moderation", () => {
    it("allows normal cricket chat", () => {
      expect(moderator.moderateContent("What a great shot!").action).toBe("ALLOW");
      expect(moderator.moderateContent("Great cover drive by Kohli.").action).toBe(
        "ALLOW",
      );
      expect(moderator.moderateContent("Wicket! That's out!").action).toBe("ALLOW");
    });

    it("blocks prohibited keywords", () => {
      expect(
        moderator.moderateContent("Check out this casino site").action,
      ).toBe("BLOCK");
      expect(
        moderator.moderateContent("Win the lottery now!").action,
      ).toBe("BLOCK");
      expect(moderator.moderateContent("Viagra spam").action).toBe("BLOCK");
    });

    it("blocks all-caps shouting", () => {
      expect(
        moderator.moderateContent("THIS IS ALL CAPS SHOUTING").action,
      ).toBe("BLOCK");
      // Short all-caps is fine
      expect(moderator.moderateContent("OMG").action).toBe("ALLOW");
    });

    it("blocks excessive character repetition", () => {
      expect(moderator.moderateContent("Noooooo ball!").action).toBe("BLOCK");
      expect(moderator.moderateContent("Wooooow").action).toBe("BLOCK");
    });

    it("blocks symbol-heavy messages", () => {
      expect(moderator.moderateContent("@#$%^&*()").action).toBe("BLOCK");
    });

    it("requires review for URLs", () => {
      expect(
        moderator.moderateContent("Visit https://example.com").action,
      ).toBe("REVIEW");
    });

    it("requires review for phone numbers", () => {
      expect(moderator.moderateContent("Call 555-123-4567").action).toBe(
        "REVIEW",
      );
    });

    it("requires review for email addresses", () => {
      expect(moderator.moderateContent("Contact me at user@example.com").action).toBe(
        "REVIEW",
      );
    });
  });
});
