import { describe, expect, it } from "vitest";
import {
  deriveCurrentOverBowler,
  selectBowlerForOver,
} from "./bowler-manager.js";

describe("deriveCurrentOverBowler", () => {
  it("returns null when over has no deliveries", () => {
    expect(deriveCurrentOverBowler([], 1)).toBeNull();
  });

  it("returns the bowler of the current over", () => {
    const deliveries = [
      { overNumber: 1, bowlerId: "B1" },
      { overNumber: 1, bowlerId: "B1" },
    ];
    expect(deriveCurrentOverBowler(deliveries, 1)).toBe("B1");
  });

  it("returns null for an over with no deliveries", () => {
    const deliveries = [
      { overNumber: 1, bowlerId: "B1" },
    ];
    expect(deriveCurrentOverBowler(deliveries, 2)).toBeNull();
  });
});

describe("selectBowlerForOver", () => {
  const bowlers = [
    { id: "B1", battingOrder: 1 },
    { id: "B2", battingOrder: 2 },
    { id: "B3", battingOrder: 3 },
  ];

  it("excludes the previous over's bowler", () => {
    const result = selectBowlerForOver(bowlers, "B1");
    expect(result.bowlerId).not.toBe("B1");
  });

  it("selects the lowest battingOrder among eligible", () => {
    const result = selectBowlerForOver(bowlers, "B3");
    expect(result.bowlerId).toBe("B1");
  });

  it("allows any bowler for the first over (no exclusion)", () => {
    const result = selectBowlerForOver(bowlers, null);
    expect(result.bowlerId).toBe("B1");
  });

  it("throws when no eligible bowler remains", () => {
    expect(() => selectBowlerForOver([{ id: "B1", battingOrder: 1 }], "B1")).toThrow(
      "No eligible bowlers available",
    );
  });
});
