import { describe, expect, it } from "vitest";
import {
  validateTwoOpeners,
  reconstructStrikeStateFromLedger,
} from "./innings-state-manager.js";

describe("validateTwoOpeners", () => {
  it("returns first two batters in batting order", () => {
    const result = validateTwoOpeners([
      { id: "P3", battingOrder: 3 },
      { id: "P1", battingOrder: 1 },
      { id: "P2", battingOrder: 2 },
    ]);
    expect(result.strikerId).toBe("P1");
    expect(result.nonStrikerId).toBe("P2");
  });

  it("throws when fewer than 2 eligible players", () => {
    expect(() =>
      validateTwoOpeners([{ id: "P1", battingOrder: 1 }]),
    ).toThrow("fewer than 2 eligible players");
  });

  it("throws when no players", () => {
    expect(() => validateTwoOpeners([])).toThrow(
      "fewer than 2 eligible players",
    );
  });
});

describe("reconstructStrikeStateFromLedger", () => {
  const squad = new Set(["A", "B", "C", "D"]);

  it("returns null for empty deliveries", () => {
    expect(reconstructStrikeStateFromLedger([], squad)).toBeNull();
  });

  it("returns first delivery's striker/non-striker for single delivery", () => {
    const result = reconstructStrikeStateFromLedger(
      [
        {
          seq: 1n,
          overNumber: 1,
          strikerId: "A",
          nonStrikerId: "B",
          batRuns: 0,
          extraRuns: 0,
          extraType: "NONE",
          isWicket: false,
          wicketType: null,
          dismissedPlayerId: null,
          dismissedEnd: null,
        },
      ],
      squad,
    );
    expect(result).toEqual({ strikerId: "A", nonStrikerId: "B" });
  });

  it("rotates strike on odd single across deliveries", () => {
    const result = reconstructStrikeStateFromLedger(
      [
        {
          seq: 1n,
          overNumber: 1,
          strikerId: "A",
          nonStrikerId: "B",
          batRuns: 1,
          extraRuns: 0,
          extraType: "NONE",
          isWicket: false,
          wicketType: null,
          dismissedPlayerId: null,
          dismissedEnd: null,
        },
        {
          seq: 2n,
          overNumber: 1,
          strikerId: "B",
          nonStrikerId: "A",
          batRuns: 0,
          extraRuns: 0,
          extraType: "NONE",
          isWicket: false,
          wicketType: null,
          dismissedPlayerId: null,
          dismissedEnd: null,
        },
      ],
      squad,
    );
    expect(result).toEqual({ strikerId: "B", nonStrikerId: "A" });
  });

  it("does not rotate on even runs", () => {
    const result = reconstructStrikeStateFromLedger(
      [
        {
          seq: 1n,
          overNumber: 1,
          strikerId: "A",
          nonStrikerId: "B",
          batRuns: 0,
          extraRuns: 0,
          extraType: "NONE",
          isWicket: false,
          wicketType: null,
          dismissedPlayerId: null,
          dismissedEnd: null,
        },
        {
          seq: 2n,
          overNumber: 1,
          strikerId: "A",
          nonStrikerId: "B",
          batRuns: 2,
          extraRuns: 0,
          extraType: "NONE",
          isWicket: false,
          wicketType: null,
          dismissedPlayerId: null,
          dismissedEnd: null,
        },
      ],
      squad,
    );
    expect(result).toEqual({ strikerId: "A", nonStrikerId: "B" });
  });

  it("applies end-of-over swap when over number changes", () => {
    const result = reconstructStrikeStateFromLedger(
      [
        {
          seq: 1n,
          overNumber: 1,
          strikerId: "A",
          nonStrikerId: "B",
          batRuns: 0,
          extraRuns: 0,
          extraType: "NONE",
          isWicket: false,
          wicketType: null,
          dismissedPlayerId: null,
          dismissedEnd: null,
        },
        {
          seq: 2n,
          overNumber: 2,
          strikerId: "B",
          nonStrikerId: "A",
          batRuns: 0,
          extraRuns: 0,
          extraType: "NONE",
          isWicket: false,
          wicketType: null,
          dismissedPlayerId: null,
          dismissedEnd: null,
        },
      ],
      squad,
    );
    expect(result).toEqual({ strikerId: "B", nonStrikerId: "A" });
  });

  it("throws on strike state mismatch", () => {
    expect(() =>
      reconstructStrikeStateFromLedger(
        [
          {
            seq: 1n,
            overNumber: 1,
            strikerId: "A",
            nonStrikerId: "B",
            batRuns: 1,
            extraRuns: 0,
            extraType: "NONE",
            isWicket: false,
            wicketType: null,
            dismissedPlayerId: null,
            dismissedEnd: null,
          },
          {
            seq: 2n,
            overNumber: 1,
            strikerId: "A",
            nonStrikerId: "B",
            batRuns: 0,
            extraRuns: 0,
            extraType: "NONE",
            isWicket: false,
            wicketType: null,
            dismissedPlayerId: null,
            dismissedEnd: null,
          },
        ],
        squad,
      ),
    ).toThrow("strike state mismatch");
  });

  it("throws on missing strikerId", () => {
    expect(() =>
      reconstructStrikeStateFromLedger(
        [
          {
            seq: 1n,
            overNumber: 1,
            strikerId: "",
            nonStrikerId: "B",
            batRuns: 0,
            extraRuns: 0,
            extraType: "NONE",
            isWicket: false,
            wicketType: null,
            dismissedPlayerId: null,
            dismissedEnd: null,
          },
        ],
        squad,
      ),
    ).toThrow("missing striker/non-striker");
  });

  it("throws when striker equals non-striker", () => {
    expect(() =>
      reconstructStrikeStateFromLedger(
        [
          {
            seq: 1n,
            overNumber: 1,
            strikerId: "A",
            nonStrikerId: "A",
            batRuns: 0,
            extraRuns: 0,
            extraType: "NONE",
            isWicket: false,
            wicketType: null,
            dismissedPlayerId: null,
            dismissedEnd: null,
          },
        ],
        squad,
      ),
    ).toThrow("same player");
  });

  it("throws when dismissed player not at either end", () => {
    expect(() =>
      reconstructStrikeStateFromLedger(
        [
          {
            seq: 1n,
            overNumber: 1,
            strikerId: "A",
            nonStrikerId: "B",
            batRuns: 0,
            extraRuns: 0,
            extraType: "NONE",
            isWicket: false,
            wicketType: null,
            dismissedPlayerId: null,
            dismissedEnd: null,
          },
          {
            seq: 2n,
            overNumber: 1,
            strikerId: "A",
            nonStrikerId: "B",
            batRuns: 0,
            extraRuns: 1,
            extraType: "NONE",
            isWicket: true,
            wicketType: "BOWLED",
            dismissedPlayerId: "C",
            dismissedEnd: "STRIKER",
          },
        ],
        squad,
      ),
    ).toThrow("not at either end");
  });

  it("run-out on no-ball with 1 run: striker dismissed at striker's end after rotation", () => {
    const result = reconstructStrikeStateFromLedger(
      [
        {
          seq: 1n,
          overNumber: 1,
          strikerId: "A",
          nonStrikerId: "B",
          batRuns: 1,
          extraRuns: 0,
          extraType: "NONE",
          isWicket: false,
          wicketType: null,
          dismissedPlayerId: null,
          dismissedEnd: null,
        },
        {
          seq: 2n,
          overNumber: 1,
          strikerId: "C",
          nonStrikerId: "A",
          batRuns: 1,
          extraRuns: 0,
          extraType: "NO_BALL",
          isWicket: true,
          wicketType: "RUN_OUT",
          dismissedPlayerId: "B",
          dismissedEnd: "STRIKER",
        },
      ],
      squad,
    );
    expect(result).toEqual({ strikerId: "C", nonStrikerId: "A" });
  });

  it("run-out on no-ball with 1 run: non-striker dismissed at non-striker's end after rotation", () => {
    const result = reconstructStrikeStateFromLedger(
      [
        {
          seq: 1n,
          overNumber: 1,
          strikerId: "A",
          nonStrikerId: "B",
          batRuns: 1,
          extraRuns: 0,
          extraType: "NONE",
          isWicket: false,
          wicketType: null,
          dismissedPlayerId: null,
          dismissedEnd: null,
        },
        {
          seq: 2n,
          overNumber: 1,
          strikerId: "B",
          nonStrikerId: "C",
          batRuns: 1,
          extraRuns: 0,
          extraType: "NO_BALL",
          isWicket: true,
          wicketType: "RUN_OUT",
          dismissedPlayerId: "A",
          dismissedEnd: "NON_STRIKER",
        },
      ],
      squad,
    );
    expect(result).toEqual({ strikerId: "B", nonStrikerId: "C" });
  });

  it("non-run-out wicket: bowled striker out with 1 run — no pre-dismissal rotation", () => {
    const result = reconstructStrikeStateFromLedger(
      [
        {
          seq: 1n,
          overNumber: 1,
          strikerId: "A",
          nonStrikerId: "B",
          batRuns: 1,
          extraRuns: 0,
          extraType: "NONE",
          isWicket: false,
          wicketType: null,
          dismissedPlayerId: null,
          dismissedEnd: null,
        },
        {
          seq: 2n,
          overNumber: 1,
          strikerId: "C",
          nonStrikerId: "B",
          batRuns: 0,
          extraRuns: 0,
          extraType: "NONE",
          isWicket: true,
          wicketType: "BOWLED",
          dismissedPlayerId: "A",
          dismissedEnd: null,
        },
      ],
      squad,
    );
    expect(result).toEqual({ strikerId: "C", nonStrikerId: "B" });
  });

  it("end-of-over swap + wicket on final legal ball: replacement then swap", () => {
    const result = reconstructStrikeStateFromLedger(
      [
        {
          seq: 1n,
          overNumber: 1,
          strikerId: "A",
          nonStrikerId: "B",
          batRuns: 0,
          extraRuns: 0,
          extraType: "NONE",
          isWicket: false,
          wicketType: null,
          dismissedPlayerId: null,
          dismissedEnd: null,
        },
        {
          seq: 2n,
          overNumber: 1,
          strikerId: "C",
          nonStrikerId: "B",
          batRuns: 0,
          extraRuns: 0,
          extraType: "NONE",
          isWicket: true,
          wicketType: "BOWLED",
          dismissedPlayerId: "A",
          dismissedEnd: "STRIKER",
        },
        {
          seq: 3n,
          overNumber: 2,
          strikerId: "B",
          nonStrikerId: "C",
          batRuns: 0,
          extraRuns: 0,
          extraType: "NONE",
          isWicket: false,
          wicketType: null,
          dismissedPlayerId: null,
          dismissedEnd: null,
        },
      ],
      squad,
    );
    expect(result).toEqual({ strikerId: "B", nonStrikerId: "C" });
  });
});
