/**
 * Derive the bowler of the current (ongoing) over from the delivery ledger.
 *
 * Returns the bowlerId if the over has at least one delivery, otherwise null.
 */
export function deriveCurrentOverBowler(
  deliveries: Array<{ overNumber: number; bowlerId: string }>,
  overNumber: number,
): string | null {
  const overDeliveries = deliveries.filter((d) => d.overNumber === overNumber);
  if (overDeliveries.length === 0) return null;
  return overDeliveries[overDeliveries.length - 1].bowlerId;
}

/**
 * Select a bowler for a new over.
 *
 * Excludes the previous over's bowler (no consecutive overs). If no eligible
 * bowler remains, throws a configuration error.
 */
export function selectBowlerForOver(
  availableBowlers: Array<{ id: string; battingOrder: number }>,
  excludeBowlerId: string | null,
): { bowlerId: string } {
  const eligible = excludeBowlerId
    ? availableBowlers.filter((b) => b.id !== excludeBowlerId)
    : [...availableBowlers];

  if (eligible.length === 0) {
    throw new Error(
      "No eligible bowlers available: consecutive-over constraint unsatisfiable.",
    );
  }

  // Deterministic tiebreaker: lowest battingOrder
  eligible.sort((a, b) => a.battingOrder - b.battingOrder);
  return { bowlerId: eligible[0].id };
}
