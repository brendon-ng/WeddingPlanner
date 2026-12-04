import type { Tier } from "./model";

/**
 * Finds a new party's place in an already-ranked tier by asking "if only one
 * could come, who?" against the middle of the remaining range, halving it each
 * time (binary insertion). Placing among n parties takes about log2(n) answers.
 */
export type Placement = {
  partyId: string;
  tier: Tier;
  /** Snapshot of the tier's ranked ids (best first) when placement started. */
  ranked: string[];
  /** The new party belongs somewhere in ranked[lo..hi] (insertion index range). */
  lo: number;
  hi: number;
  /** Earlier [lo, hi] pairs, for undo. */
  history: [number, number][];
};

export function startPlacement(partyId: string, tier: Tier, ranked: string[]): Placement {
  const others = ranked.filter((id) => id !== partyId);
  return { partyId, tier, ranked: others, lo: 0, hi: others.length, history: [] };
}

export function isDone(p: Placement): boolean {
  return p.lo >= p.hi;
}

/** The ranked party to compare against next. */
export function opponentIndex(p: Placement): number {
  return Math.floor((p.lo + p.hi) / 2);
}

export function opponentId(p: Placement): string | null {
  return isDone(p) ? null : p.ranked[opponentIndex(p)];
}

/** Questions left in the worst case. */
export function questionsLeft(p: Placement): number {
  const span = p.hi - p.lo;
  return span <= 0 ? 0 : Math.ceil(Math.log2(span + 1));
}

export type Answer = "new" | "existing" | "tie";

export function answer(p: Placement, a: Answer): Placement {
  const mid = opponentIndex(p);
  const history: [number, number][] = [...p.history, [p.lo, p.hi]];
  if (a === "new") return { ...p, hi: mid, history };
  if (a === "existing") return { ...p, lo: mid + 1, history };
  // Too close to call: settle right below the one it was compared with.
  return { ...p, lo: mid + 1, hi: mid + 1, history };
}

export function undo(p: Placement): Placement {
  const last = p.history[p.history.length - 1];
  if (!last) return p;
  return { ...p, lo: last[0], hi: last[1], history: p.history.slice(0, -1) };
}

/** Final insertion index into the tier's ranking (once `isDone`). */
export function insertionIndex(p: Placement): number {
  return p.lo;
}
