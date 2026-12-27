import { ExtraType } from "../../../../generated/prisma/client.js";

/**
 * Compute the strike-affecting runs for a delivery.
 *
 * Per CRICKET_ENGINE_SPECIFICATION.md §4:
 * - Wide/no-ball penalty runs alone do not rotate strike; completed runs do.
 * - Byes and leg-byes affect strike.
 *
 * Validation in delivery-persistence.service.ts forces batRuns === 0 for WIDE,
 * BYE, and LEG_BYE. Therefore:
 *   - WIDE: strike-affecting runs = batRuns (always 0) → even → no rotation
 *   - NO_BALL: strike-affecting runs = batRuns (may be > 0)
 *   - BYE: strike-affecting runs = extraRuns
 *   - LEG_BYE: strike-affecting runs = extraRuns
 *   - NONE: strike-affecting runs = batRuns
 */
export function computeStrikeAffectingRuns(
  batRuns: number,
  extraRuns: number,
  extraType: ExtraType,
): number {
  switch (extraType) {
    case ExtraType.WIDE:
    case ExtraType.NO_BALL:
      return batRuns;
    case ExtraType.BYE:
    case ExtraType.LEG_BYE:
      return extraRuns;
    case ExtraType.NONE:
    default:
      return batRuns;
  }
}

/**
 * Rotate strike based on completed runs.
 *
 * Odd completed runs change ends; even completed runs do not.
 * Returns { nextStrikerId, nextNonStrikerId, swapped }.
 */
export function rotateStrikeOnRuns(
  currentStrikerId: string,
  currentNonStrikerId: string,
  strikeAffectingRuns: number,
): {
  nextStrikerId: string;
  nextNonStrikerId: string;
  swapped: boolean;
} {
  if (strikeAffectingRuns % 2 !== 0) {
    return {
      nextStrikerId: currentNonStrikerId,
      nextNonStrikerId: currentStrikerId,
      swapped: true,
    };
  }
  return {
    nextStrikerId: currentStrikerId,
    nextNonStrikerId: currentNonStrikerId,
    swapped: false,
  };
}

/**
 * Swap the two batters at the end of an over.
 */
export function swapAtEndOfOver(
  currentStrikerId: string,
  currentNonStrikerId: string,
): {
  nextStrikerId: string;
  nextNonStrikerId: string;
} {
  return {
    nextStrikerId: currentNonStrikerId,
    nextNonStrikerId: currentStrikerId,
  };
}

/**
 * Replace a dismissed batter.
 *
 * The replacement comes to the dismissed batter's end; the surviving batter
 * stays at their end.
 *
 * Returns { nextStrikerId, nextNonStrikerId, replacementPlayerId }.
 * replacementPlayerId is null if no replacement is available (all out).
 */
export function replaceBatterAfterWicket(
  currentStrikerId: string,
  currentNonStrikerId: string,
  dismissedPlayerId: string,
  dismissedEnd: "STRIKER" | "NON_STRIKER" | undefined,
  availableBatters: string[],
): {
  nextStrikerId: string | null;
  nextNonStrikerId: string | null;
  replacementPlayerId: string | null;
} {
  const dismissedAtStriker = dismissedEnd === "STRIKER" ? dismissedPlayerId === currentStrikerId : undefined;
  const dismissedAtNonStriker =
    dismissedEnd === "NON_STRIKER" ? dismissedPlayerId === currentNonStrikerId : undefined;

  // For non-run-out wickets, dismissedEnd is undefined; determine by player ID
  let replacementEnd: "STRIKER" | "NON_STRIKER" | null = null;
  if (dismissedEnd === "STRIKER") {
    replacementEnd = "STRIKER";
  } else if (dismissedEnd === "NON_STRIKER") {
    replacementEnd = "NON_STRIKER";
  } else if (dismissedPlayerId === currentStrikerId) {
    replacementEnd = "STRIKER";
  } else if (dismissedPlayerId === currentNonStrikerId) {
    replacementEnd = "NON_STRIKER";
  } else {
    // Dismissed player is not at either end — inconsistent state
    return {
      nextStrikerId: null,
      nextNonStrikerId: null,
      replacementPlayerId: null,
    };
  }

  const replacement = availableBatters[0] ?? null;

  if (replacementEnd === "STRIKER") {
    return {
      nextStrikerId: replacement,
      nextNonStrikerId: currentNonStrikerId,
      replacementPlayerId: replacement,
    };
  }
  return {
    nextStrikerId: currentStrikerId,
    nextNonStrikerId: replacement,
    replacementPlayerId: replacement,
  };
}
