/**
 * Integrity proof for an offline deck snapshot (checkpoint 8).
 *
 * The download records what it verified online: the owner, the list, the authoritative raw count of
 * the same predicate the download reads with, and a fingerprint of the card identities. A snapshot is
 * proven complete only while it still matches that record. The fingerprint catches truncation and
 * partial downloads. It does not defend against deliberate edits to local storage.
 *
 * Pure: no storage, no network. Callers decide what a proof permits.
 */
export const OFFLINE_DECK_PROOF_VERSION = 1;

export interface OfflineDeckVerification {
  version: typeof OFFLINE_DECK_PROOF_VERSION;
  listId: string;
  userId: string;
  expectedRawCount: number;
  cardIdsDigest: string;
  verifiedAt: string;
}

export type OfflineDeckProof =
  | { proven: true; expectedRawCount: number }
  | {
      proven: false;
      reason: "no-verification" | "version-unknown" | "identity-mismatch" | "count-mismatch" | "digest-mismatch";
    };

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK_64 = 0xffffffffffffffffn;

/**
 * FNV-1a 64-bit over the sorted card ids, one id per line, with the id count appended.
 * Order-insensitive, deterministic across runtimes, and independent of storage encoding.
 */
export function fingerprintCardIds(ids: readonly string[]): string {
  const text = [...ids].sort().join("\n");
  let hash = FNV_OFFSET;
  for (let index = 0; index < text.length; index++) {
    hash ^= BigInt(text.charCodeAt(index));
    hash = (hash * FNV_PRIME) & MASK_64;
  }
  return `${hash.toString(16).padStart(16, "0")}:${ids.length}`;
}

/**
 * Builds the verification to persist. Returns null unless the rows read equal the authoritative count.
 * A null, missing or mismatched count never produces a proof.
 */
export function buildOfflineDeckVerification(input: {
  listId: string;
  userId: string;
  flashcardIds: readonly string[];
  expectedRawCount: number | null;
  verifiedAt: string;
}): OfflineDeckVerification | null {
  const expected = input.expectedRawCount;
  if (expected === null || !Number.isInteger(expected) || expected < 0) return null;
  if (input.flashcardIds.length !== expected) return null;
  return {
    version: OFFLINE_DECK_PROOF_VERSION,
    listId: input.listId,
    userId: input.userId,
    expectedRawCount: expected,
    cardIdsDigest: fingerprintCardIds(input.flashcardIds),
    verifiedAt: input.verifiedAt,
  };
}

/** Decides whether a stored snapshot is still the deck that was verified for this owner and list. */
export function proveOfflineDeck(input: {
  snapshot: {
    listId: string;
    userId?: string | null;
    flashcards: readonly { id: string }[];
    deckVerification?: OfflineDeckVerification | null;
  };
  listId: string;
  userId: string | null;
}): OfflineDeckProof {
  const verification = input.snapshot.deckVerification;
  if (!verification) return { proven: false, reason: "no-verification" };
  if (verification.version !== OFFLINE_DECK_PROOF_VERSION) return { proven: false, reason: "version-unknown" };
  const identityMatches = !!input.userId
    && input.snapshot.listId === input.listId
    && verification.listId === input.listId
    && input.snapshot.userId === input.userId
    && verification.userId === input.userId;
  if (!identityMatches) return { proven: false, reason: "identity-mismatch" };
  const ids = input.snapshot.flashcards.map((card) => card.id);
  if (ids.length !== verification.expectedRawCount) return { proven: false, reason: "count-mismatch" };
  if (fingerprintCardIds(ids) !== verification.cardIdsDigest) return { proven: false, reason: "digest-mismatch" };
  return { proven: true, expectedRawCount: verification.expectedRawCount };
}
