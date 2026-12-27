/**
 * Validate that at least two eligible opening batters exist.
 *
 * Returns the first two batters in batting order (striker, non-striker).
 * Throws if fewer than two eligible players exist.
 */
export function validateTwoOpeners(
  squadPlayers: Array<{ id: string; battingOrder: number }>,
): { strikerId: string; nonStrikerId: string } {
  const playing = squadPlayers.filter((p) => p.battingOrder != null).sort(
    (a, b) => a.battingOrder - b.battingOrder,
  );
  if (playing.length < 2) {
    throw new Error(
      "Innings cannot start: batting team has fewer than 2 eligible players.",
    );
  }
  return {
    strikerId: playing[0].id,
    nonStrikerId: playing[1].id,
  };
}

/**
 * Compute strike-affecting runs for a delivery.
 *
 * Per CRICKET_ENGINE_SPECIFICATION.md §4:
 * - Wide/no-ball penalty runs alone do not rotate strike; completed runs do.
 * - Byes and leg-byes affect strike.
 */
function computeStrikeAffectingRuns(
  batRuns: number,
  extraRuns: number,
  extraType: string,
): number {
  if (extraType === "WIDE" || extraType === "NO_BALL") return batRuns;
  if (extraType === "BYE" || extraType === "LEG_BYE") return extraRuns;
  return batRuns;
}

/**
 * Reconstruct strike state from the delivery ledger.
 *
 * Replays deliveries in sequence order, applying strike rotation rules at each
 * step. Validates that each delivery's striker/non-striker match the expected
 * state derived from previous deliveries. On any inconsistency, throws an error
 * requiring manual recovery — never guesses.
 *
 * For wicket deliveries, validates that the dismissed player was at the claimed
 * end and that the replacement batter (stored in the delivery record) is a valid
 * squad member not already dismissed and not currently at the crease.
 *
 * Returns { strikerId, nonStrikerId } for the state after the last delivery,
 * or null if the innings has no deliveries (genuinely fresh).
 */
export function reconstructStrikeStateFromLedger(
  deliveries: Array<{
    seq: bigint;
    overNumber: number;
    strikerId: string;
    nonStrikerId: string;
    batRuns: number;
    extraRuns: number;
    extraType: string;
    isWicket: boolean;
    wicketType: string | null;
    dismissedPlayerId: string | null;
    dismissedEnd: string | null;
  }>,
  squadPlayerIds: Set<string>,
): { strikerId: string; nonStrikerId: string } | null {
  if (deliveries.length === 0) return null;

  // Validate all required fields present on every delivery
  for (const d of deliveries) {
    if (!d.strikerId || !d.nonStrikerId) {
      throw new Error(
        `Innings delivery seq ${d.seq} missing striker/non-striker; cannot reconstruct strike state. Manual recovery required.`,
      );
    }
    if (d.strikerId === d.nonStrikerId) {
      throw new Error(
        `Innings delivery seq ${d.seq}: striker and non-striker are the same player. Manual recovery required.`,
      );
    }
    if (!squadPlayerIds.has(d.strikerId) || !squadPlayerIds.has(d.nonStrikerId)) {
      throw new Error(
        `Innings delivery seq ${d.seq}: striker or non-striker not in playing squad. Manual recovery required.`,
      );
    }
  }

  let expectedStriker = deliveries[0].strikerId;
  let expectedNonStriker = deliveries[0].nonStrikerId;

  // Track dismissed batters
  const dismissedIds = new Set<string>();

  // Track previous delivery for rotation computation
  let prevDelivery = deliveries[0];

  for (let i = 1; i < deliveries.length; i++) {
    const d = deliveries[i];

    // Step 1: If over number changed, an end-of-over strike swap occurred
    if (d.overNumber !== prevDelivery.overNumber) {
      [expectedStriker, expectedNonStriker] = [
        expectedNonStriker,
        expectedStriker,
      ];
    }

    // Step 2: Apply rotation from the previous delivery.
    // Per spec: non-run-out wickets (BOWLED, CAUGHT, LBW, STUMPED, HIT_WICKET)
    // do not combine dismissal with completed runs — no pre-dismissal rotation.
    // Run-outs DO rotate on odd runs before the dismissal-end check.
    const prevIsNonRunOutWicket =
      prevDelivery.isWicket && prevDelivery.wicketType !== "RUN_OUT";
    if (!prevIsNonRunOutWicket) {
      const strikeAffectingRuns = computeStrikeAffectingRuns(
        prevDelivery.batRuns,
        prevDelivery.extraRuns,
        prevDelivery.extraType,
      );
      if (strikeAffectingRuns % 2 !== 0) {
        [expectedStriker, expectedNonStriker] = [
          expectedNonStriker,
          expectedStriker,
        ];
      }
    }

    // Step 3: Validate current delivery against expected state.
    // For non-wicket deliveries, the recorded striker/non-striker ARE the
    // expected state (rotation already applied). For wicket deliveries, the
    // recorded positions include the replacement batter.
    if (!d.isWicket) {
      if (d.strikerId !== expectedStriker) {
        throw new Error(
          `Innings delivery seq ${d.seq}: strike state mismatch. Expected striker ${expectedStriker}, got ${d.strikerId}. Manual recovery required.`,
        );
      }
      if (d.nonStrikerId !== expectedNonStriker) {
        throw new Error(
          `Innings delivery seq ${d.seq}: strike state mismatch. Expected non-striker ${expectedNonStriker}, got ${d.nonStrikerId}. Manual recovery required.`,
        );
      }
    }

    // Step 4: If current delivery is a wicket, validate dismissal and replacement.
    if (d.isWicket) {
      const dismissedId = d.dismissedPlayerId;
      if (!dismissedId) {
        throw new Error(
          `Innings delivery seq ${d.seq}: wicket without dismissed player. Manual recovery required.`,
        );
      }
      if (dismissedId !== expectedStriker && dismissedId !== expectedNonStriker) {
        throw new Error(
          `Innings delivery seq ${d.seq}: dismissed player ${dismissedId} is not at either end. Manual recovery required.`,
        );
      }

      // Validate dismissedEnd if provided (only for RUN_OUT).
      // At this point, expectedStriker/expectedNonStriker reflect post-rotation
      // positions (for run-outs) or pre-delivery positions (for non-run-out wickets).
      if (d.dismissedEnd) {
        const dismissedAtStriker = dismissedId === expectedStriker;
        const dismissedAtNonStriker = dismissedId === expectedNonStriker;
        if (d.dismissedEnd === "STRIKER" && !dismissedAtStriker) {
          throw new Error(
            `Innings delivery seq ${d.seq}: run-out dismissedEnd STRIKER but player ${dismissedId} is at non-striker's end. Manual recovery required.`,
          );
        }
        if (d.dismissedEnd === "NON_STRIKER" && !dismissedAtNonStriker) {
          throw new Error(
            `Innings delivery seq ${d.seq}: run-out dismissedEnd NON_STRIKER but player ${dismissedId} is at striker's end. Manual recovery required.`,
          );
        }
      }

      dismissedIds.add(dismissedId);

      // The replacement batter is stored in delivery[i].strikerId or .nonStrikerId
      // at the dismissed end. Validate the replacement is eligible.
      const replacementEnd = dismissedId === expectedStriker ? "STRIKER" : "NON_STRIKER";
      const replacementId =
        replacementEnd === "STRIKER" ? d.strikerId : d.nonStrikerId;
      const survivingId =
        replacementEnd === "STRIKER" ? d.nonStrikerId : d.strikerId;

      if (!squadPlayerIds.has(replacementId)) {
        throw new Error(
          `Innings delivery seq ${d.seq}: replacement batter ${replacementId} not in playing squad. Manual recovery required.`,
        );
      }
      if (dismissedIds.has(replacementId)) {
        throw new Error(
          `Innings delivery seq ${d.seq}: replacement batter ${replacementId} already dismissed. Manual recovery required.`,
        );
      }
      if (replacementId === survivingId) {
        throw new Error(
          `Innings delivery seq ${d.seq}: replacement batter equals surviving batter. Manual recovery required.`,
        );
      }

      // Expected state for next iteration: replacement at dismissed end,
      // survivor stays. The delivery record already has replacement in place.
      expectedStriker = d.strikerId;
      expectedNonStriker = d.nonStrikerId;
    }

    prevDelivery = d;
  }

  return { strikerId: expectedStriker, nonStrikerId: expectedNonStriker };
}
