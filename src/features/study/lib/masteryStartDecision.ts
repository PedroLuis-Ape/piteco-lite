/**
 * Start decision for a mastery session (pure: no storage, no React).
 *
 * The claim is the only point where the engine learns whether an open row already
 * exists for the scope. A fresh state may use that row only when the claim created
 * it, or when the engine restored the state it is about to write. Without either,
 * the existing row is left alone and the start is blocked.
 *
 * The decision takes no card index on purpose. Rounds and previous-card navigation
 * may move the index backwards after the start, and that is legitimate.
 */
export type MasteryClaimOutcome =
  | { status: "created"; id: string }
  | { status: "existing"; id: string }
  | { status: "unknown" }
  | { status: "failed" };

export type MasteryStartDecision =
  | { action: "adopt"; reason: "created" | "restored"; sessionId: string }
  | { action: "keep-local"; reason: "restored-unconfirmed"; sessionId: null }
  | { action: "block"; reason: "conflict" | "unconfirmed"; sessionId: string | null };

export function decideMasteryStart(input: {
  restored: boolean;
  claim: MasteryClaimOutcome;
}): MasteryStartDecision {
  const { restored, claim } = input;
  if (claim.status === "created") return { action: "adopt", reason: "created", sessionId: claim.id };
  if (claim.status === "existing") {
    return restored
      ? { action: "adopt", reason: "restored", sessionId: claim.id }
      : { action: "block", reason: "conflict", sessionId: claim.id };
  }
  return restored
    ? { action: "keep-local", reason: "restored-unconfirmed", sessionId: null }
    : { action: "block", reason: "unconfirmed", sessionId: null };
}
