/**
 * Finds a party's place in a list's ranking by asking "if only one could
 * come, who?" against the middle of the remaining range, halving it each time
 * (binary insertion). Placing among n parties takes about log2(n) answers.
 *
 * An optional starting hint only picks the first party to compare with. It
 * never narrows the range up front, so a wrong guess costs at most one extra
 * question and can't trap a party in the wrong part of the list.
 */
export type Placement = {
  partyId: string;
  /** Snapshot of the list's ranked ids (best first, without this party) when placement started. */
  ranked: string[];
  /** The party belongs somewhere in ranked[lo..hi] (insertion index range). */
  lo: number;
  hi: number;
  /** Index to compare with first, from the hint; null for the plain middle. */
  firstPivot: number | null;
  /** Earlier [lo, hi] pairs, for undo. */
  history: [number, number][];
};

/** Where a new party roughly lands, as a fraction from the top (0) to the bottom (1). */
export type StartHint = "top" | "middle" | "bottom" | "unsure";

export const START_HINTS: { value: StartHint; label: string; fraction: number | null }[] = [
  { value: "top", label: "Near the top", fraction: 0.15 },
  { value: "middle", label: "Somewhere in the middle", fraction: 0.5 },
  { value: "bottom", label: "Near the bottom", fraction: 0.85 },
  { value: "unsure", label: "Not sure", fraction: null },
];

export function startPlacement(partyId: string, ranked: string[], hint: StartHint = "unsure"): Placement {
  const others = ranked.filter((id) => id !== partyId);
  const fraction = START_HINTS.find((h) => h.value === hint)?.fraction ?? null;
  const firstPivot =
    fraction === null || others.length === 0 ? null : Math.min(others.length - 1, Math.max(0, Math.round(fraction * (others.length - 1))));
  return { partyId, ranked: others, lo: 0, hi: others.length, firstPivot, history: [] };
}

export function isDone(p: Placement): boolean {
  return p.lo >= p.hi;
}

/** The ranked index to compare against next. */
export function opponentIndex(p: Placement): number {
  if (p.history.length === 0 && p.firstPivot !== null) return p.firstPivot;
  return Math.floor((p.lo + p.hi) / 2);
}

export function opponentId(p: Placement): string | null {
  return isDone(p) ? null : p.ranked[opponentIndex(p)];
}

/** Questions left in the worst case. */
export function questionsLeft(p: Placement): number {
  const span = p.hi - p.lo;
  if (span <= 0) return 0;
  if (p.history.length === 0 && p.firstPivot !== null) {
    const bigger = Math.max(p.firstPivot - p.lo, p.hi - p.firstPivot - 1);
    return 1 + (bigger <= 0 ? 0 : Math.ceil(Math.log2(bigger + 1)));
  }
  return Math.ceil(Math.log2(span + 1));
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

/** Final insertion index into the snapshot (once `isDone`). */
export function insertionIndex(p: Placement): number {
  return p.lo;
}
