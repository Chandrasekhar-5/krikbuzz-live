import { describe, expect, it } from "vitest";
import { ExtraType } from "../../../../generated/prisma/client.js";
import {
  computeStrikeAffectingRuns,
  rotateStrikeOnRuns,
  swapAtEndOfOver,
  replaceBatterAfterWicket,
} from "./strike-manager.js";

describe("computeStrikeAffectingRuns", () => {
  it("returns batRuns for NONE", () => {
    expect(computeStrikeAffectingRuns(4, 0, ExtraType.NONE)).toBe(4);
  });

  it("returns batRuns (0) for WIDE", () => {
    expect(computeStrikeAffectingRuns(0, 1, ExtraType.WIDE)).toBe(0);
  });

  it("returns batRuns for NO_BALL", () => {
    expect(computeStrikeAffectingRuns(1, 1, ExtraType.NO_BALL)).toBe(1);
  });

  it("returns extraRuns for BYE", () => {
    expect(computeStrikeAffectingRuns(0, 1, ExtraType.BYE)).toBe(1);
  });

  it("returns extraRuns for LEG_BYE", () => {
    expect(computeStrikeAffectingRuns(0, 2, ExtraType.LEG_BYE)).toBe(2);
  });
});

describe("rotateStrikeOnRuns", () => {
  it("rotates on odd runs", () => {
    const result = rotateStrikeOnRuns("A", "B", 1);
    expect(result.nextStrikerId).toBe("B");
    expect(result.nextNonStrikerId).toBe("A");
    expect(result.swapped).toBe(true);
  });

  it("does not rotate on even runs", () => {
    const result = rotateStrikeOnRuns("A", "B", 2);
    expect(result.nextStrikerId).toBe("A");
    expect(result.nextNonStrikerId).toBe("B");
    expect(result.swapped).toBe(false);
  });

  it("does not rotate on zero runs", () => {
    const result = rotateStrikeOnRuns("A", "B", 0);
    expect(result.nextStrikerId).toBe("A");
    expect(result.nextNonStrikerId).toBe("B");
    expect(result.swapped).toBe(false);
  });

  it("rotates on three runs (odd)", () => {
    const result = rotateStrikeOnRuns("A", "B", 3);
    expect(result.nextStrikerId).toBe("B");
    expect(result.nextNonStrikerId).toBe("A");
    expect(result.swapped).toBe(true);
  });
});

describe("swapAtEndOfOver", () => {
  it("swaps the two batters", () => {
    const result = swapAtEndOfOver("A", "B");
    expect(result.nextStrikerId).toBe("B");
    expect(result.nextNonStrikerId).toBe("A");
  });
});

describe("replaceBatterAfterWicket", () => {
  const availableBatters = ["C", "D", "E"];

  it("replaces striker at striker's end", () => {
    const result = replaceBatterAfterWicket("A", "B", "A", "STRIKER", availableBatters);
    expect(result.nextStrikerId).toBe("C");
    expect(result.nextNonStrikerId).toBe("B");
    expect(result.replacementPlayerId).toBe("C");
  });

  it("replaces non-striker at non-striker's end", () => {
    const result = replaceBatterAfterWicket("A", "B", "B", "NON_STRIKER", availableBatters);
    expect(result.nextStrikerId).toBe("A");
    expect(result.nextNonStrikerId).toBe("C");
    expect(result.replacementPlayerId).toBe("C");
  });

  it("determines replacement end from dismissed player ID when dismissedEnd undefined", () => {
    const result = replaceBatterAfterWicket("A", "B", "A", undefined, availableBatters);
    expect(result.nextStrikerId).toBe("C");
    expect(result.nextNonStrikerId).toBe("B");
  });

  it("returns null when dismissed player not at either end", () => {
    const result = replaceBatterAfterWicket("A", "B", "C", undefined, availableBatters);
    expect(result.nextStrikerId).toBeNull();
    expect(result.nextNonStrikerId).toBeNull();
    expect(result.replacementPlayerId).toBeNull();
  });

  it("returns null replacement when no replacement available; survivor stays", () => {
    const result = replaceBatterAfterWicket("A", "B", "A", "STRIKER", []);
    expect(result.nextStrikerId).toBeNull();
    expect(result.nextNonStrikerId).toBe("B");
    expect(result.replacementPlayerId).toBeNull();
  });
});
